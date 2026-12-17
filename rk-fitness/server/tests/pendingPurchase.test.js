// Stage 9.4: pending checkout lifecycle. A Pending membership is a 30-minute checkout
// intent; verified capture always wins, and cancellation/expiry never rewrite Payment history.
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const app = require('../server');
const Membership = require('../models/Membership');
const Payment = require('../models/Payment');
const Plan = require('../models/Plan');
const User = require('../models/User');
const razorpay = require('../config/razorpay');
const { signCheckoutMessage } = require('../utils/verifySignature');
const { connectTestDb, disconnectTestDb, startServer, stopServer } = require('./helpers');

const TEST_PLAN_PREFIX = 'Pending Purchase Test Plan ';
const TEST_EMAIL_RE = /^test\.pending\./;
const KEY_SECRET = 'pending-purchase-test-secret';
const MINUTE = 60 * 1000;

let server;
let baseUrl;
let plan;
let seq = 0;

const RUN = `${Date.now().toString(36)}`;
const uniqueEmail = (label) =>
  `test.pending.${RUN}.${String(label).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${(seq += 1)}@example.test`;

const request = async (path, options = {}) => {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};

const asUser = async (label) => {
  const user = await User.create({
    name: 'Pending Purchase Tester',
    email: uniqueEmail(label),
    phone: '+919999999992',
    passwordHash: 'test-only-no-login',
  });
  const token = jwt.sign({ id: user._id.toString(), role: 'user' }, process.env.JWT_SECRET, { expiresIn: '1h' });
  return { user, token };
};

const auth = (token) => (token ? { Authorization: `Bearer ${token}` } : {});

const createOrder = (token) =>
  request('/api/payments/create-order', {
    method: 'POST',
    headers: auth(token),
    body: JSON.stringify({ planId: plan._id.toString() }),
  });

const getPending = (token) =>
  request('/api/payments/pending', { headers: auth(token) });

const cancelPending = (token, membershipId) =>
  request('/api/payments/cancel', {
    method: 'POST',
    headers: auth(token),
    body: JSON.stringify(membershipId ? { membershipId } : {}),
  });

// The reviewer's clock is controlled by moving the server-written createdAt, not by sleeping.
const ageMembership = (membershipId, minutes = 31) =>
  Membership.collection.updateOne(
    { _id: membershipId },
    { $set: { createdAt: new Date(Date.now() - minutes * MINUTE) } }
  );

let gatewayBehaviour;
const gatewayFor = ({ orderId, paymentId, amount = 99900, currency = 'INR', status = 'captured', order_id }) => ({
  id: paymentId,
  order_id: order_id || orderId,
  amount,
  currency,
  status,
});

const stubClient = () => ({
  orders: {
    create: async (args) => {
      seq += 1;
      return { id: `order_pending_${RUN}_${seq}`, amount: args.amount, currency: args.currency };
    },
  },
  payments: {
    fetch: async () => gatewayBehaviour,
  },
});

const signed = ({ orderId, paymentId }) => ({
  razorpay_order_id: orderId,
  razorpay_payment_id: paymentId,
  razorpay_signature: signCheckoutMessage({ orderId, paymentId, secret: KEY_SECRET }),
});

const verify = (token, payload) =>
  request('/api/payments/verify', {
    method: 'POST',
    headers: auth(token),
    body: JSON.stringify(payload),
  });

const startCheckoutFor = async (label) => {
  const { user, token } = await asUser(label);
  const created = await createOrder(token);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const membership = await Membership.findById(created.body.order.membershipId);
  const payment = await Payment.findOne({ membershipId: membership._id });
  return { user, token, order: created.body.order, membership, payment };
};

test.before(async () => {
  await connectTestDb();
  process.env.PAYMENT_PROVIDER = 'razorpay';
  process.env.RAZORPAY_KEY_ID = 'rzp_test_pendingsuite';
  process.env.RAZORPAY_KEY_SECRET = KEY_SECRET;
  razorpay.setClient(stubClient());
  await Plan.deleteMany({ name: { $regex: `^${TEST_PLAN_PREFIX}` } });
  plan = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Monthly`,
    durationInMonths: 1,
    price: 999,
    description: 'Monthly',
  });
  server = await startServer(app);
  baseUrl = server.baseUrl;
});

test.after(async () => {
  razorpay.setClient(null);
  const users = await User.find({ email: TEST_EMAIL_RE }).select('_id');
  const ids = users.map((u) => u._id);
  await Payment.deleteMany({ userId: { $in: ids } });
  await Membership.deleteMany({ userId: { $in: ids } });
  await User.deleteMany({ email: TEST_EMAIL_RE });
  await Plan.deleteMany({ name: { $regex: `^${TEST_PLAN_PREFIX}` } });
  await stopServer(server);
  await disconnectTestDb();
});

test.beforeEach(() => {
  gatewayBehaviour = null;
  process.env.PAYMENT_PROVIDER = 'razorpay';
  process.env.RAZORPAY_KEY_ID = 'rzp_test_pendingsuite';
  process.env.RAZORPAY_KEY_SECRET = KEY_SECRET;
  razorpay.setClient(stubClient());
});

test('a pending checkout can be resumed with the same order within 30 minutes', async () => {
  const { token, order, payment } = await startCheckoutFor('resume');

  const first = await getPending(token);
  assert.equal(first.status, 200);
  assert.equal(first.body.pending.canResume, true);
  assert.equal(first.body.pending.membershipId, order.membershipId);
  assert.equal(first.body.pending.order.id, order.id);
  assert.equal(first.body.pending.order.id, payment.razorpayOrderId);
  assert.equal(first.body.pending.order.amount, 99900);
  assert.equal(first.body.pending.plan.name, `${TEST_PLAN_PREFIX}Monthly`);
  assert.ok(new Date(first.body.pending.expiresAt) > new Date(), 'the 30-minute window is server-computed');

  const second = await getPending(token);
  assert.equal(second.body.pending.order.id, order.id, 'resume never creates a second order');
  assert.equal(await Payment.countDocuments({ userId: payment.userId }), 1);
});

test('the resume view requires authentication and is scoped to the caller', async () => {
  const owner = await startCheckoutFor('resume-owner');
  const stranger = await asUser('resume-stranger');

  const unauthenticated = await request('/api/payments/pending');
  assert.equal(unauthenticated.status, 401);

  const foreign = await getPending(stranger.token);
  assert.equal(foreign.status, 200);
  assert.equal(foreign.body.pending, null);

  const own = await getPending(owner.token);
  assert.equal(own.status, 200);
  assert.equal(own.body.pending.membershipId, owner.membership._id.toString());
});

test('after 30 minutes the checkout is closed, the Payment is preserved, and a new purchase is allowed', async () => {
  const { user, token, membership, payment } = await startCheckoutFor('expire');
  await ageMembership(membership._id);

  const resumed = await getPending(token);
  assert.equal(resumed.status, 200);
  assert.equal(resumed.body.pending, null);
  assert.equal(resumed.body.expired, true);

  const closed = await Membership.findById(membership._id);
  assert.equal(closed.status, 'Expired');
  assert.equal(closed.startDate, null);
  assert.equal(closed.endDate, null);
  const audit = await Payment.findById(payment._id);
  assert.equal(audit.status, 'Created', 'expiry is not a payment success or failure');
  assert.equal(audit.razorpayPaymentId, undefined);

  const replacement = await createOrder(token);
  assert.equal(replacement.status, 201, JSON.stringify(replacement.body));
  assert.notEqual(replacement.body.order.membershipId, membership._id.toString());
  assert.equal(await Membership.countDocuments({ userId: user._id, status: 'Pending' }), 1);
  assert.equal(await Payment.countDocuments({ userId: user._id }), 2, 'the old audit row still exists');
});

test('member-facing membership endpoints apply the same expiry and keep the audit row', async () => {
  const { token, membership, payment } = await startCheckoutFor('membership-expiry');
  await ageMembership(membership._id);

  const current = await request('/api/memberships/my-membership', { headers: auth(token) });
  assert.equal(current.status, 200);
  assert.equal(current.body.membership, null, 'a closed checkout is not the current membership');

  const history = await request('/api/memberships/history', { headers: auth(token) });
  assert.equal(history.status, 200);
  const row = history.body.memberships.find((item) => item.id === membership._id.toString());
  assert.ok(row, 'the audit membership row is preserved');
  assert.equal(row.status, 'Expired');
  assert.equal(row.startDate, null);
  assert.equal(row.endDate, null);
  assert.equal((await Payment.findById(payment._id)).status, 'Created');
});

test('a pre-existing pending row with no payment no longer blocks a new purchase', async () => {
  const { user, token } = await asUser('orphan-pending');
  const orphan = await Membership.create({
    userId: user._id,
    planId: plan._id,
    status: 'Pending',
    startDate: null,
    endDate: null,
  });

  const created = await createOrder(token);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.notEqual(created.body.order.membershipId, orphan._id.toString());

  const closed = await Membership.findById(orphan._id);
  assert.equal(closed.status, 'Expired');
  assert.equal(closed.startDate, null);
  assert.equal(closed.endDate, null);
  assert.equal(await Payment.countDocuments({ membershipId: orphan._id }), 0);
});

test('only the owner can cancel an unpaid checkout, and cancellation preserves the Payment audit', async () => {
  const owner = await startCheckoutFor('cancel-owner');
  const stranger = await asUser('cancel-stranger');

  const foreign = await cancelPending(stranger.token, owner.membership._id.toString());
  assert.equal(foreign.status, 404, 'ownership is not revealed');
  assert.equal((await Membership.findById(owner.membership._id)).status, 'Pending');

  const cancelled = await cancelPending(owner.token, owner.membership._id.toString());
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.cancelled, true);
  assert.equal((await Membership.findById(owner.membership._id)).status, 'Expired');

  const audit = await Payment.findById(owner.payment._id);
  assert.equal(audit.status, 'Created');
  assert.equal(audit.razorpayOrderId, owner.payment.razorpayOrderId);

  const again = await cancelPending(owner.token, owner.membership._id.toString());
  assert.equal(again.status, 200);
  assert.equal(again.body.alreadyClosed, true);

  const replacement = await createOrder(owner.token);
  assert.equal(replacement.status, 201, JSON.stringify(replacement.body));
});

test('a captured payment cannot be cancelled, even if activation was interrupted', async () => {
  const { token, membership, payment } = await startCheckoutFor('captured-crash');
  const paymentId = `pay_${RUN}_crash_captured`;
  await Payment.updateOne(
    { _id: payment._id },
    { $set: { status: 'Captured', razorpayPaymentId: paymentId } }
  );

  const response = await cancelPending(token, membership._id.toString());
  assert.equal(response.status, 409);
  assert.equal(response.body.code, 'PAYMENT_ALREADY_CAPTURED');
  assert.equal((await Membership.findById(membership._id)).status, 'Pending');
  assert.equal((await Payment.findById(payment._id)).status, 'Captured');
});

test('cancellation after activation is refused and leaves the Active membership untouched', async () => {
  const { token, membership, payment, order } = await startCheckoutFor('active-cancel');
  const paymentId = `pay_${RUN}_active_cancel`;
  gatewayBehaviour = gatewayFor({ orderId: order.id, paymentId });
  const activated = await verify(token, signed({ orderId: order.id, paymentId }));
  assert.equal(activated.status, 200);
  assert.equal(activated.body.activated, true);
  const before = await Membership.findById(membership._id);

  const cancelled = await cancelPending(token, membership._id.toString());
  assert.equal(cancelled.status, 409);
  const after = await Membership.findById(membership._id);
  assert.equal(after.status, 'Active');
  assert.equal(after.startDate.getTime(), before.startDate.getTime());
  assert.equal(after.endDate.getTime(), before.endDate.getTime());
  assert.equal((await Payment.findById(payment._id)).status, 'Captured');
});

test('capture before expiry activates the membership instead of losing it', async () => {
  const { token, membership, order } = await startCheckoutFor('capture-before-expiry');
  await ageMembership(membership._id);
  const paymentId = `pay_${RUN}_before_expiry`;
  gatewayBehaviour = gatewayFor({ orderId: order.id, paymentId });

  const response = await verify(token, signed({ orderId: order.id, paymentId }));
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.activated, true);
  assert.equal(response.body.membership.status, 'Active');
  assert.ok(response.body.membership.startDate && response.body.membership.endDate);
  assert.equal((await Payment.findOne({ razorpayOrderId: order.id })).status, 'Captured');
});

test('expired checkouts cannot be cancelled and report expiry clearly', async () => {
  const { token, membership } = await startCheckoutFor('cancel-expired');
  await ageMembership(membership._id);

  const response = await cancelPending(token, membership._id.toString());
  assert.equal(response.status, 410);
  assert.equal(response.body.code, 'PENDING_PURCHASE_EXPIRED');
  const closed = await Membership.findById(membership._id);
  assert.equal(closed.status, 'Expired');
  assert.equal(closed.startDate, null);
  assert.equal(closed.endDate, null);
});

test('a concurrent cancel and capture cannot leave a captured payment without its membership', async () => {
  const { token, membership, payment, order } = await startCheckoutFor('cancel-capture-race');
  const paymentId = `pay_${RUN}_cancel_capture_race`;
  gatewayBehaviour = gatewayFor({ orderId: order.id, paymentId });
  const payload = signed({ orderId: order.id, paymentId });

  const [cancelResult, verifyResult] = await Promise.all([
    cancelPending(token, membership._id.toString()),
    verify(token, payload),
  ]);

  assert.equal(verifyResult.status, 200, JSON.stringify(verifyResult.body));
  assert.equal(verifyResult.body.activated, true);
  assert.ok([200, 409].includes(cancelResult.status), `unexpected cancel status ${cancelResult.status}`);

  assert.equal((await Payment.findById(payment._id)).status, 'Captured', 'capture is never undone');
  const after = await Membership.findById(membership._id);
  assert.equal(after.status, 'Active', 'capture wins the race and the membership exists');
});

test('concurrent cancel and purchase never create two pending rows, and a later retry succeeds', async () => {
  const { user, token, membership } = await startCheckoutFor('cancel-purchase-race');

  const [cancelResult, purchaseResult] = await Promise.all([
    cancelPending(token, membership._id.toString()),
    createOrder(token),
  ]);
  assert.equal(cancelResult.status, 200, JSON.stringify(cancelResult.body));
  assert.ok([201, 409].includes(purchaseResult.status), JSON.stringify(purchaseResult.body));
  const pendingAfterRace = await Membership.countDocuments({ userId: user._id, status: 'Pending' });
  assert.ok([0, 1].includes(pendingAfterRace), 'never two pending rows');
  assert.equal((await Membership.findById(membership._id)).status, 'Expired');

  if (purchaseResult.status === 409 || pendingAfterRace === 0) {
    const retry = await createOrder(token);
    assert.equal(retry.status, 201, JSON.stringify(retry.body));
  }
  assert.equal(await Membership.countDocuments({ userId: user._id, status: 'Pending' }), 1);

  const pending = await Membership.findOne({ userId: user._id, status: 'Pending' });
  assert.ok(await Payment.findOne({ membershipId: pending._id }), 'the pending row always has a payment flow');
});

test('an unverified client-side failure does not release the pending slot', async () => {
  const { token, membership, payment, order } = await startCheckoutFor('unverified-failure');
  const paymentId = `pay_${RUN}_authorized`;
  gatewayBehaviour = gatewayFor({ orderId: order.id, paymentId, status: 'authorized' });

  const response = await verify(token, signed({ orderId: order.id, paymentId }));
  assert.equal(response.status, 409);
  assert.equal((await Membership.findById(membership._id)).status, 'Pending');
  assert.equal((await Payment.findById(payment._id)).status, 'Created');

  const pending = await getPending(token);
  assert.equal(pending.body.pending.canResume, true, 'the user may still complete the checkout');
});
