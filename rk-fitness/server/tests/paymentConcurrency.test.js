// Stage 2 proof: two DIFFERENT paid purchases for the SAME user, confirmed at the same
// time, must land on that user's timeline sequentially (never from the same stale state).
// Runs against the real test database with real MongoDB transactions; no mocked transactions.
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const Membership = require('../models/Membership');
const Payment = require('../models/Payment');
const Plan = require('../models/Plan');
const User = require('../models/User');
const { confirmPayment } = require('../utils/paymentConfirmation');
const { addCalendarMonths } = require('../utils/membershipDates');
const { connectTestDb, disconnectTestDb } = require('./helpers');

const TEST_PLAN_PREFIX = 'Concurrency Test Plan ';
const TEST_EMAIL_RE = /^test\.concurrency\./;
const RUN = Date.now().toString(36);

let plan;

test.before(async () => {
  await connectTestDb();
  await Plan.deleteMany({ name: { $regex: `^${TEST_PLAN_PREFIX}` } });
  plan = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Monthly`,
    durationInMonths: 1,
    price: 999,
    description: 'Monthly',
  });
});

test.after(async () => {
  const users = await User.find({ email: TEST_EMAIL_RE }).select('_id');
  await Payment.deleteMany({ userId: { $in: users.map((u) => u._id) } });
  await Membership.deleteMany({ userId: { $in: users.map((u) => u._id) } });
  await User.deleteMany({ email: TEST_EMAIL_RE });
  await Plan.deleteMany({ name: { $regex: `^${TEST_PLAN_PREFIX}` } });
  await disconnectTestDb();
});

// One open checkout per user (one_pending_per_user partial index). A second purchase can
// only exist once the first checkout was closed, which leaves an `Expired` row with null
// dates — a state activation still honours.
const seedOrder = async ({ user, index, closed = false }) => {
  const membership = await Membership.create({
    userId: user._id,
    planId: plan._id,
    status: 'Pending',
    startDate: null,
    endDate: null,
  });
  if (closed) {
    // Closing a checkout is done by update (closePendingMembership), which skips setters.
    await Membership.updateOne({ _id: membership._id }, { $set: { status: 'Expired' } });
  }
  const orderId = `order_${RUN}_conc_${index}`;
  const payment = await Payment.create({
    userId: user._id,
    membershipId: membership._id,
    planId: plan._id,
    razorpayOrderId: orderId,
    amount: 99900,
    currency: 'INR',
    status: 'Created',
    planSnapshot: {
      planId: plan._id,
      name: plan.name,
      durationInMonths: plan.durationInMonths,
      amount: 99900,
    },
  });
  return { membership, payment, orderId };
};

const gatewayFor = ({ orderId, paymentId }) => ({
  id: paymentId,
  order_id: orderId,
  amount: 99900,
  currency: 'INR',
  status: 'captured',
});

test('two different purchases for the same user confirm concurrently into sequential periods', async () => {
  const user = await User.create({
    name: 'Concurrency Tester',
    email: `test.concurrency.${RUN}@example.test`,
    phone: '+919999999992',
    passwordHash: 'test-only-no-login',
  });

  const first = await seedOrder({ user, index: 'a', closed: true });
  const second = await seedOrder({ user, index: 'b' });
  const paymentIdA = `pay_${RUN}_conc_a`;
  const paymentIdB = `pay_${RUN}_conc_b`;
  assert.notEqual(paymentIdA, paymentIdB);

  // Two confirmations are started in the same tick; both hit the database at once.
  const [resultA, resultB] = await Promise.all([
    confirmPayment({
      userId: user._id,
      razorpayOrderId: first.orderId,
      razorpayPaymentId: paymentIdA,
      gatewayPayment: gatewayFor({ orderId: first.orderId, paymentId: paymentIdA }),
      provenance: 'verify',
    }),
    confirmPayment({
      userId: user._id,
      razorpayOrderId: second.orderId,
      razorpayPaymentId: paymentIdB,
      gatewayPayment: gatewayFor({ orderId: second.orderId, paymentId: paymentIdB }),
      provenance: 'verify',
    }),
  ]);

  assert.equal(resultA.activated, true, 'first confirmation activated its membership');
  assert.equal(resultB.activated, true, 'second confirmation activated its membership');

  const paymentA = await Payment.findById(first.payment._id);
  const paymentB = await Payment.findById(second.payment._id);
  assert.equal(paymentA.status, 'Captured');
  assert.equal(paymentB.status, 'Captured');
  assert.equal(paymentA.razorpayPaymentId, paymentIdA);
  assert.equal(paymentB.razorpayPaymentId, paymentIdB);

  const membershipA = await Membership.findById(first.membership._id);
  const membershipB = await Membership.findById(second.membership._id);
  assert.equal(membershipA.status, 'Active');
  assert.equal(membershipB.status, 'Active');
  assert.equal(await Membership.countDocuments({ userId: user._id, status: 'Active' }), 2);

  // Exactly one inherited the other's endDate. With two concurrent confirmations one
  // transaction must retry after the other's per-user write, so the retried one reads the
  // winner's committed dates and queues directly behind them.
  const [earlier, later] =
    membershipA.startDate.getTime() <= membershipB.startDate.getTime()
      ? [membershipA, membershipB]
      : [membershipB, membershipA];

  assert.equal(
    later.startDate.getTime(),
    earlier.endDate.getTime(),
    'the second period starts exactly at the first period\'s end'
  );
  assert.ok(earlier.endDate > earlier.startDate, 'each period is forward in time');
  assert.ok(later.endDate > later.startDate);
  assert.ok(
    earlier.endDate <= later.startDate,
    'periods do not overlap'
  );
  assert.equal(
    later.endDate.getTime(),
    addCalendarMonths(earlier.endDate, plan.durationInMonths).getTime(),
    'second period has the purchased duration measured from the boundary'
  );

  // Both start edges are on the same calendar instant chain; the second cannot have been
  // computed from a stale (no-active-membership) read of the user's timeline.
  assert.ok(
    Math.abs(earlier.startDate.getTime() - later.startDate.getTime()) > 0,
    'the two periods are distinct'
  );
});
