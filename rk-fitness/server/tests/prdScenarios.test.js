// Stage 9.6: end-to-end backend coverage for the PRD Section 10 scenarios that were not
// already proven by an existing test. Every other scenario is mapped to an existing suite in
// the Stage 9.6 coverage matrix; this file deliberately does not duplicate those tests.
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const app = require('../server');
const Membership = require('../models/Membership');
const Payment = require('../models/Payment');
const Plan = require('../models/Plan');
const User = require('../models/User');
const razorpay = require('../config/razorpay');
const { addCalendarMonths } = require('../utils/membershipDates');
const { signCheckoutMessage } = require('../utils/verifySignature');
const { connectTestDb, disconnectTestDb, startServer, stopServer } = require('./helpers');

const TEST_PLAN_PREFIX = 'PRD Test Plan ';
const TEST_EMAIL_RE = /^test\.prd\./;
const KEY_SECRET = 'prd-test-key-secret-not-real';
const DAY_MS = 24 * 60 * 60 * 1000;

let server;
let baseUrl;
let monthly;
let sixMonth;
let yearly;

const RUN = `${Date.now().toString(36)}`;
let seq = 0;
let fetchBehaviour;
let fetchCalls;

const request = async (path, options = {}) => {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};

const makeUser = async (label) => {
  seq += 1;
  return User.create({
    name: 'PRD Tester',
    email: `test.prd.${RUN}.${label}.${seq}@example.test`,
    phone: '+919999999999',
    passwordHash: 'test-only-no-login',
  });
};

const signFor = (user) =>
  jwt.sign({ id: user._id.toString(), role: 'user' }, process.env.JWT_SECRET, { expiresIn: '1h' });

const auth = (user) => ({ Authorization: `Bearer ${signFor(user)}` });

const stubClient = () => ({
  orders: {
    create: async (args) => {
      seq += 1;
      return { id: `order_prd_${RUN}_${seq}`, amount: args.amount, currency: args.currency };
    },
  },
  payments: {
    fetch: async () => {
      fetchCalls += 1;
      return fetchBehaviour;
    },
  },
});

// The real PRD purchase journey: order -> signed checkout callback -> server-side gateway
// fetch -> verification -> activation. No database rows are seeded for the paid path.
const purchaseAndVerify = async ({ user, plan, label }) => {
  const orderResponse = await request('/api/payments/create-order', {
    method: 'POST',
    headers: auth(user),
    body: JSON.stringify({ planId: plan._id.toString() }),
  });
  assert.equal(orderResponse.status, 201, `${label}: ${JSON.stringify(orderResponse.body)}`);

  const order = orderResponse.body.order;
  const paymentId = `pay_prd_${RUN}_${label}`;
  fetchBehaviour = {
    id: paymentId,
    order_id: order.id,
    amount: order.amount,
    currency: 'INR',
    status: 'captured',
  };

  const verifyResponse = await request('/api/payments/verify', {
    method: 'POST',
    headers: auth(user),
    body: JSON.stringify({
      razorpay_order_id: order.id,
      razorpay_payment_id: paymentId,
      razorpay_signature: signCheckoutMessage({ orderId: order.id, paymentId, secret: KEY_SECRET }),
    }),
  });

  return { order, paymentId, verifyResponse };
};

test.before(async () => {
  await connectTestDb();
  process.env.PAYMENT_PROVIDER = 'razorpay';
  process.env.RAZORPAY_KEY_ID = 'rzp_test_prdharness';
  process.env.RAZORPAY_KEY_SECRET = KEY_SECRET;
  await Plan.deleteMany({ name: { $regex: `^${TEST_PLAN_PREFIX}` } });

  monthly = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Monthly`,
    durationInMonths: 1,
    price: 999,
    description: 'PRD monthly',
  });
  sixMonth = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Six Month`,
    durationInMonths: 6,
    price: 4999,
    description: 'PRD six month',
  });
  yearly = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Yearly`,
    durationInMonths: 12,
    price: 8999,
    description: 'PRD yearly',
  });

  server = await startServer(app);
  baseUrl = server.baseUrl;
});

test.after(async () => {
  razorpay.setClient(null);
  try {
    const users = await User.find({ email: TEST_EMAIL_RE }).select('_id');
    const userIds = users.map((user) => user._id);
    await Payment.deleteMany({ userId: { $in: userIds } });
    await Membership.deleteMany({ userId: { $in: userIds } });
    await User.deleteMany({ email: TEST_EMAIL_RE });
    await Plan.deleteMany({ name: { $regex: `^${TEST_PLAN_PREFIX}` } });
  } finally {
    await stopServer(server);
    await disconnectTestDb();
  }
});

test.beforeEach(() => {
  fetchBehaviour = null;
  fetchCalls = 0;
  razorpay.setClient(stubClient());
});

// PRD 7, 8, 9 and 10: all three plan durations succeed and the expiry is the exact calendar
// duration from the activation start date, not a fixed 30-day approximation.
test('monthly, six-month and yearly purchases activate with exact calendar durations', async () => {
  for (const [label, plan] of [
    ['monthly', monthly],
    ['six-month', sixMonth],
    ['yearly', yearly],
  ]) {
    const user = await makeUser(label);
    const { order, paymentId, verifyResponse } = await purchaseAndVerify({ user, plan, label });

    assert.equal(verifyResponse.status, 200, `${label}: ${JSON.stringify(verifyResponse.body)}`);
    assert.equal(verifyResponse.body.activated, true);
    assert.equal(verifyResponse.body.payment.status, 'Captured');

    const activated = verifyResponse.body.membership;
    assert.equal(activated.status, 'Active');
    const start = new Date(activated.startDate);
    const end = new Date(activated.endDate);
    assert.ok(Math.abs(Date.now() - start.getTime()) < 60_000, `${label}: a new term starts now`);
    assert.equal(
      end.toISOString(),
      addCalendarMonths(start, plan.durationInMonths).toISOString(),
      `${label}: expiry is the bought calendar duration`
    );

    const stored = await Membership.findById(activated.id);
    assert.equal(stored.planId.toString(), plan._id.toString());

    const payment = await Payment.findOne({ razorpayPaymentId: paymentId });
    assert.equal(payment.amount, order.amount);
    assert.equal(payment.planSnapshot.durationInMonths, plan.durationInMonths);
    assert.equal(payment.planSnapshot.name, plan.name);
    assert.equal(payment.planSnapshot.amount, payment.amount);
  }
});

// PRD 12: a term ending in the past is never current, is lazily persisted as Expired, and a
// new purchase starts from now rather than being queued behind the expired end date.
test('an expired membership is handled as expired and a new term starts from now', async () => {
  const user = await makeUser('expired');
  const now = Date.now();
  const stale = await Membership.create({
    userId: user._id,
    planId: monthly._id,
    status: 'Active',
    startDate: new Date(now - 40 * DAY_MS),
    endDate: new Date(now - 10 * DAY_MS),
  });

  const mine = await request('/api/memberships/my-membership', { headers: auth(user) });
  assert.equal(mine.status, 200);
  assert.equal(mine.body.current, null, 'an ended term is not current');
  assert.equal(mine.body.membership.id, stale._id.toString());
  assert.equal(mine.body.membership.state, 'expired');
  assert.equal(mine.body.expired.id, stale._id.toString());
  assert.equal(mine.body.membership.remainingDays, 0);
  assert.equal((await Membership.findById(stale._id)).status, 'Expired', 'lazy expiry persisted');

  const history = await request('/api/memberships/history', { headers: auth(user) });
  assert.equal(
    history.body.memberships.find((membership) => membership.id === stale._id.toString()).state,
    'expired'
  );

  const { verifyResponse } = await purchaseAndVerify({ user, plan: monthly, label: 'after-expiry' });
  assert.equal(verifyResponse.status, 200, JSON.stringify(verifyResponse.body));
  const replacement = verifyResponse.body.membership;
  assert.notEqual(replacement.id, stale._id.toString());
  assert.ok(
    Math.abs(Date.now() - new Date(replacement.startDate).getTime()) < 60_000,
    'a purchase with no current term starts now instead of queuing after the expired term'
  );
});
