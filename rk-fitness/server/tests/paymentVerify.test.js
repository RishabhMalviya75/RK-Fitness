// POST /api/payments/verify. The Razorpay SDK is stubbed: no real gateway call is made.
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const app = require('../server');
const Membership = require('../models/Membership');
const Payment = require('../models/Payment');
const Plan = require('../models/Plan');
const User = require('../models/User');
const razorpay = require('../config/razorpay');
const { signCheckoutMessage } = require('../utils/verifySignature');
const { addCalendarMonths } = require('../utils/membershipDates');
const { confirmPayment, ConfirmationError } = require('../utils/paymentConfirmation');
const { connectTestDb, disconnectTestDb, startServer, stopServer } = require('./helpers');

const TEST_PLAN_PREFIX = 'Verify Test Plan ';
const TEST_EMAIL_RE = /^test\.verify\./;
const KEY_SECRET = 'verify-test-key-secret';

let server;
let baseUrl;
let plan;
let shortPlan;

const RUN = `${Date.now().toString(36)}`;
const uniqueEmail = (label) =>
  `test.verify.${RUN}.${String(label).toLowerCase().replace(/[^a-z0-9]+/g, '-')}@example.test`;

const request = async (path, options = {}) => {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};

const signFor = async (email) => {
  let user = await User.findOne({ email });
  if (!user) {
    user = await User.create({ name: 'Verify Tester', email, phone: '+919999999991', passwordHash: 'test-only-no-login' });
  }
  return { user, token: jwt.sign({ id: user._id.toString(), role: 'user' }, process.env.JWT_SECRET, { expiresIn: '1h' }) };
};

// Gateway stub: `payments.fetch` returns whatever the current scenario sets.
let fetchBehaviour;
let fetchedIds;
const stubClient = () => {
  fetchedIds = [];
  return {
    payments: {
      fetch: async (paymentId) => {
        fetchedIds.push(paymentId);
        if (fetchBehaviour instanceof Error) throw fetchBehaviour;
        return fetchBehaviour;
      },
    },
  };
};

const DAY = 24 * 60 * 60 * 1000;
let seq = 0;

// Seeds a Pending membership + Created payment, returning what Stage 3 would have stored.
const seedOrder = async ({
  user,
  planDoc = plan,
  amount = 99900,
  status = 'Created',
  razorpayOrderId,
  snapshot,
} = {}) => {
  seq += 1;
  const membership = await Membership.create({
    userId: user._id,
    planId: planDoc._id,
    status: 'Pending',
    startDate: null,
    endDate: null,
  });
  const orderId = razorpayOrderId || `order_${RUN}_${seq}`;
  const payment = await Payment.create({
    userId: user._id,
    membershipId: membership._id,
    planId: planDoc._id,
    razorpayOrderId: orderId,
    amount,
    currency: 'INR',
    status,
    ...(snapshot ? { planSnapshot: snapshot } : {}),
  });
  return { membership, payment, orderId };
};

const snapshotFor = (planDoc, amount, overrides = {}) => ({
  planId: planDoc._id,
  name: planDoc.name,
  durationInMonths: planDoc.durationInMonths,
  amount,
  ...overrides,
});

// Recreates the crash window: the Payment claim is committed, then the membership write dies
// before the process could roll back (so the payment stays Captured with a matching id).
// (findByIdAndUpdate skips setters, hence an updateOne for the claim.)
const crashAfterClaim = async ({ user, orderId, paymentId, planDoc = plan, amount = 99900 }) => {
  const { membership, payment } = await seedOrder({ user, planDoc, amount, razorpayOrderId: orderId });
  await Payment.updateOne(
    { _id: payment._id },
    { $set: { status: 'Captured', razorpayPaymentId: paymentId, confirmedVia: 'verify' } }
  );
  const claimed = await Payment.findById(payment._id);
  assert.equal(claimed.status, 'Captured', 'precondition: the payment claim is durable');
  assert.equal(claimed.razorpayPaymentId, paymentId);
  return { membership, payment: claimed };
};

const gatewayFor = ({ orderId, paymentId, amount = 99900, currency = 'INR', status = 'captured', order_id } = {}) => ({
  id: paymentId,
  order_id: order_id || orderId,
  amount,
  currency,
  status,
});

const verify = (token, payload) =>
  request('/api/payments/verify', {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: JSON.stringify(payload),
  });

// Builds a correctly signed request for a seeded order.
const signed = ({ orderId, paymentId, secret = KEY_SECRET }) => ({
  razorpay_order_id: orderId,
  razorpay_payment_id: paymentId,
  razorpay_signature: signCheckoutMessage({ orderId, paymentId, secret }),
});

test.before(async () => {
  await connectTestDb();
  process.env.PAYMENT_PROVIDER = 'razorpay';
  process.env.RAZORPAY_KEY_SECRET = KEY_SECRET;
  process.env.RAZORPAY_KEY_ID = 'rzp_test_verifyharness';
  await Plan.deleteMany({ name: { $regex: `^${TEST_PLAN_PREFIX}` } });

  plan = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Monthly`,
    durationInMonths: 1,
    price: 999,
    description: 'Monthly',
  });
  shortPlan = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Two Month`,
    durationInMonths: 2,
    price: 1799,
    description: 'Two month',
  });

  server = await startServer(app);
  baseUrl = server.baseUrl;
});

test.after(async () => {
  razorpay.setClient(null);
  const users = await User.find({ email: TEST_EMAIL_RE }).select('_id');
  await Payment.deleteMany({ userId: { $in: users.map((u) => u._id) } });
  await Membership.deleteMany({ userId: { $in: users.map((u) => u._id) } });
  await User.deleteMany({ email: TEST_EMAIL_RE });
  await Plan.deleteMany({ name: { $regex: `^${TEST_PLAN_PREFIX}` } });
  await stopServer(server);
  await disconnectTestDb();
});

test.beforeEach(() => {
  fetchBehaviour = null;
  razorpay.setClient(stubClient());
});

// 1
test('unauthenticated verify returns 401', async () => {
  const { status } = await verify(null, signed({ orderId: 'order_x', paymentId: 'pay_x' }));
  assert.equal(status, 401);
});

// 2
test('missing payment fields are rejected with 400', async () => {
  const { token } = await signFor(uniqueEmail('missing'));
  for (const payload of [{}, { razorpay_order_id: 'o' }, { razorpay_order_id: 'o', razorpay_payment_id: 'p' }]) {
    const { status } = await verify(token, payload);
    assert.equal(status, 400, JSON.stringify(payload));
  }
  assert.equal(fetchedIds.length, 0, 'no gateway call without a full payload');
});

// 3
test('an invalid signature is rejected with 400 and never reaches the gateway', async () => {
  const { user, token } = await signFor(uniqueEmail('bad sig'));
  const { orderId } = await seedOrder({ user });
  const forged = signCheckoutMessage({ orderId, paymentId: 'pay_1', secret: 'wrong-secret' });

  const { status } = await verify(token, { razorpay_order_id: orderId, razorpay_payment_id: 'pay_1', razorpay_signature: forged });
  assert.equal(status, 400);
  assert.equal(fetchedIds.length, 0);

  const membership = await Membership.findOne({ userId: user._id });
  assert.equal(membership.status, 'Pending', 'nothing was activated');
});

// 4
test('a valid signed captured payment activates the membership', async () => {
  const { user, token } = await signFor(uniqueEmail('happy'));
  const { membership, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_happy`;
  fetchBehaviour = gatewayFor({ orderId, paymentId });

  const { status, body } = await verify(token, signed({ orderId, paymentId }));
  assert.equal(status, 200);
  assert.equal(body.activated, true);
  assert.equal(body.membership.status, 'Active');
  assert.ok(body.membership.startDate && body.membership.endDate);
  assert.equal(body.payment.status, 'Captured');

  const stored = await Payment.findById(body.payment.id);
  assert.equal(stored.razorpayPaymentId, paymentId);

  const activated = await Membership.findById(membership._id);
  assert.equal(activated.status, 'Active');
  assert.ok(activated.endDate > activated.startDate);
});

// 5
test("another user's payment is rejected with 404 and is not activated", async () => {
  const owner = await signFor(uniqueEmail('owner'));
  const stranger = await signFor(uniqueEmail('stranger'));
  const { membership, orderId } = await seedOrder({ user: owner.user });
  const paymentId = `pay_${RUN}_other`;
  fetchBehaviour = gatewayFor({ orderId, paymentId });

  const { status, body } = await verify(stranger.token, signed({ orderId, paymentId }));
  assert.equal(status, 404, 'existence is not revealed');
  assert.equal(body.success, false);

  const untouched = await Membership.findById(membership._id);
  assert.equal(untouched.status, 'Pending');
  const stored = await Payment.findOne({ razorpayOrderId: orderId });
  assert.equal(stored.status, 'Created', 'the payment was not claimed');
  assert.equal(stored.razorpayPaymentId, undefined);
});

// 6
test('an unknown or mismatched order id is rejected', async () => {
  const { user, token } = await signFor(uniqueEmail('bad order'));

  const unknown = await verify(token, signed({ orderId: `order_${RUN}_nope`, paymentId: `pay_${RUN}_1` }));
  assert.equal(unknown.status, 404);

  // Gateway says the payment belongs to a different order than the one stored.
  const { membership, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_wrongorder`;
  fetchBehaviour = gatewayFor({ orderId, paymentId, order_id: `order_${RUN}_different` });

  const mismatch = await verify(token, signed({ orderId, paymentId }));
  assert.equal(mismatch.status, 409);
  assert.equal((await Membership.findById(membership._id)).status, 'Pending');
});

// 7
test('a payment whose membership no longer exists is rejected', async () => {
  const { user, token } = await signFor(uniqueEmail('no membership'));
  const { membership, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_gone`;
  fetchBehaviour = gatewayFor({ orderId, paymentId });
  await Membership.deleteOne({ _id: membership._id });

  const { status } = await verify(token, signed({ orderId, paymentId }));
  assert.equal(status, 409);
});

// 8
test('an amount mismatch is rejected', async () => {
  const { user, token } = await signFor(uniqueEmail('amount'));
  const { membership, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_amount`;
  fetchBehaviour = gatewayFor({ orderId, paymentId, amount: 100 });

  const { status, body } = await verify(token, signed({ orderId, paymentId }));
  assert.equal(status, 409);
  assert.match(body.message, /amount/i);
  assert.equal((await Membership.findById(membership._id)).status, 'Pending');
});

// 9
test('a currency mismatch is rejected', async () => {
  const { user, token } = await signFor(uniqueEmail('currency'));
  const { membership, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_currency`;
  fetchBehaviour = gatewayFor({ orderId, paymentId, currency: 'USD' });

  const { status, body } = await verify(token, signed({ orderId, paymentId }));
  assert.equal(status, 409);
  assert.match(body.message, /currency/i);
  assert.equal((await Membership.findById(membership._id)).status, 'Pending');
});

// 10
test('an authorized (uncaptured) payment does not activate the membership', async () => {
  const { user, token } = await signFor(uniqueEmail('authorized'));
  const { membership, payment, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_auth`;
  fetchBehaviour = gatewayFor({ orderId, paymentId, status: 'authorized' });

  const { status, body } = await verify(token, signed({ orderId, paymentId }));
  assert.equal(status, 409);
  assert.match(body.message, /not captured/i);

  assert.equal((await Membership.findById(membership._id)).status, 'Pending');
  assert.equal((await Payment.findById(payment._id)).status, 'Created');
});

// 11
// The index allows only one Pending row per user, so the "correct row" here is a
// Pending renewal queued behind an Active membership alongside an unrelated plan.
test('only the correct Pending membership is activated', async () => {
  const { user, token } = await signFor(uniqueEmail('correct row'));
  const now = new Date();
  const active = await Membership.create({
    userId: user._id,
    planId: plan._id,
    status: 'Active',
    startDate: new Date(now.getTime() - 5 * DAY),
    endDate: new Date(now.getTime() + 25 * DAY),
  });
  const pending = await seedOrder({ user, planDoc: shortPlan, amount: 179900 });
  const paymentId = `pay_${RUN}_correct`;
  fetchBehaviour = gatewayFor({ orderId: pending.orderId, paymentId, amount: 179900 });

  const { status } = await verify(token, signed({ orderId: pending.orderId, paymentId }));
  assert.equal(status, 200);

  // The pre-existing Active row is untouched; the queued Pending row became Active.
  const activeAfter = await Membership.findById(active._id);
  assert.equal(activeAfter.status, 'Active');
  assert.equal(activeAfter.planId.toString(), plan._id.toString());

  const activated = await Membership.findById(pending.membership._id);
  assert.equal(activated.status, 'Active');
  assert.equal(activated.planId.toString(), shortPlan._id.toString());
  assert.equal(await Membership.countDocuments({ userId: user._id, status: 'Active' }), 2);
});

// 12
test('duplicate verification does not activate twice', async () => {
  const { user, token } = await signFor(uniqueEmail('duplicate'));
  const { orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_dup`;
  fetchBehaviour = gatewayFor({ orderId, paymentId });

  const first = await verify(token, signed({ orderId, paymentId }));
  assert.equal(first.body.activated, true);

  const second = await verify(token, signed({ orderId, paymentId }));
  assert.equal(second.status, 200);
  assert.equal(second.body.activated, false, 'replay is idempotent');

  assert.equal(await Payment.countDocuments({ razorpayPaymentId: paymentId }), 1);
});

// 13
test('duplicate verification does not extend membership dates', async () => {
  const { user, token } = await signFor(uniqueEmail('no extend'));
  const { orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_extend`;
  fetchBehaviour = gatewayFor({ orderId, paymentId });

  const first = await verify(token, signed({ orderId, paymentId }));
  const window = { start: first.body.membership.startDate, end: first.body.membership.endDate };

  await verify(token, signed({ orderId, paymentId }));
  await verify(token, signed({ orderId, paymentId }));

  const stored = await Membership.findById(first.body.membership.id);
  assert.equal(new Date(stored.startDate).toISOString(), window.start);
  assert.equal(new Date(stored.endDate).toISOString(), window.end);
});

// 14
test('a conflicting payment id for the same order is rejected', async () => {
  const { user, token } = await signFor(uniqueEmail('conflict'));
  const { payment, orderId } = await seedOrder({ user });
  const firstId = `pay_${RUN}_first`;
  fetchBehaviour = gatewayFor({ orderId, paymentId: firstId });
  assert.equal((await verify(token, signed({ orderId, paymentId: firstId }))).status, 200);

  const secondId = `pay_${RUN}_second`;
  const { status, body } = await verify(token, signed({ orderId, paymentId: secondId }));
  assert.equal(status, 409);
  assert.match(body.message, /different payment/i);

  const stored = await Payment.findById(payment._id);
  assert.equal(stored.razorpayPaymentId, firstId, 'the first payment stays recorded');
});

// 15
test('an early renewal starts after the existing Active membership end date', async () => {
  const { user, token } = await signFor(uniqueEmail('renewal'));
  const now = new Date();
  const activeEnd = new Date(now.getTime() + 20 * DAY);
  const active = await Membership.create({
    userId: user._id,
    planId: plan._id,
    status: 'Active',
    startDate: new Date(now.getTime() - 10 * DAY),
    endDate: activeEnd,
  });

  const { orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_renew`;
  fetchBehaviour = gatewayFor({ orderId, paymentId });

  const { status, body } = await verify(token, signed({ orderId, paymentId }));
  assert.equal(status, 200);
  assert.equal(new Date(body.membership.startDate).toISOString(), activeEnd.toISOString(), 'starts where the Active term ends');
});

// 16
test('the existing Active membership is left unchanged by a renewal', async () => {
  const { user, token } = await signFor(uniqueEmail('untouched'));
  const now = new Date();
  const active = await Membership.create({
    userId: user._id,
    planId: plan._id,
    status: 'Active',
    startDate: new Date(now.getTime() - 5 * DAY),
    endDate: new Date(now.getTime() + 25 * DAY),
  });
  const before = { start: active.startDate.toISOString(), end: active.endDate.toISOString() };

  const { orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_untouched`;
  fetchBehaviour = gatewayFor({ orderId, paymentId });
  await verify(token, signed({ orderId, paymentId }));

  const after = await Membership.findById(active._id);
  assert.equal(after.status, 'Active');
  assert.equal(after.startDate.toISOString(), before.start);
  assert.equal(after.endDate.toISOString(), before.end);
});

// 16b — activation must not rewrite pre-existing overlapping Active rows. Queueing after the
// furthest end date means a sequential activation adds no further overlap.
test('activation with overlapping Active terms queues after the latest end and leaves them unchanged', async () => {
  const { user, token } = await signFor(uniqueEmail('overlap activation'));
  const now = Date.now();
  const first = await Membership.create({
    userId: user._id,
    planId: plan._id,
    status: 'Active',
    startDate: new Date(now - 20 * DAY),
    endDate: new Date(now + 10 * DAY),
  });
  const second = await Membership.create({
    userId: user._id,
    planId: plan._id,
    status: 'Active',
    startDate: new Date(now - 5 * DAY),
    endDate: new Date(now + 30 * DAY),
  });

  const { orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_overlap_activation`;
  fetchBehaviour = gatewayFor({ orderId, paymentId });

  const { status, body } = await verify(token, signed({ orderId, paymentId }));
  assert.equal(status, 200, JSON.stringify(body));
  assert.equal(body.activated, true);
  assert.equal(
    new Date(body.membership.startDate).toISOString(),
    second.endDate.toISOString(),
    'new term starts after the furthest existing end date'
  );
  assert.equal(
    new Date(body.membership.endDate).toISOString(),
    addCalendarMonths(second.endDate, 1).toISOString()
  );

  for (const original of [first, second]) {
    const stored = await Membership.findById(original._id);
    assert.equal(stored.status, 'Active');
    assert.equal(stored.startDate.toISOString(), original.startDate.toISOString());
    assert.equal(stored.endDate.toISOString(), original.endDate.toISOString());
  }
});

// 16a — the snapshot, not a subsequently edited Plan, decides the granted duration.
test('verification uses the purchase-time duration after the plan changes', async () => {
  const { user, token } = await signFor(uniqueEmail('snapshot verify'));
  const snapPlan = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Six Month Snapshot`,
    durationInMonths: 6,
    price: 4999,
    description: 'Six month snapshot',
  });
  const amount = 499900;
  const { membership, orderId } = await seedOrder({
    user,
    planDoc: snapPlan,
    amount,
    snapshot: snapshotFor(snapPlan, amount),
  });

  await Plan.updateOne(
    { _id: snapPlan._id },
    { $set: { name: `${TEST_PLAN_PREFIX}Changed`, durationInMonths: 12 } }
  );

  const paymentId = `pay_${RUN}_snapshot`;
  fetchBehaviour = gatewayFor({ orderId, paymentId, amount });
  const { status, body } = await verify(token, signed({ orderId, paymentId }));
  assert.equal(status, 200, JSON.stringify(body));
  assert.equal(body.activated, true);

  const activated = await Membership.findById(membership._id);
  assert.equal(
    activated.endDate.toISOString(),
    addCalendarMonths(activated.startDate, 6).toISOString(),
    'six bought months, not the plan’s new twelve'
  );
});

// 16b — a valid snapshot keeps working after the live Plan is deleted.
test('verification activates a snapshot-backed payment after the plan is deleted', async () => {
  const { user, token } = await signFor(uniqueEmail('snapshot deleted plan'));
  const snapPlan = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Deleted Snapshot`,
    durationInMonths: 2,
    price: 1799,
    description: 'Deleted after order',
  });
  const amount = 179900;
  const { membership, orderId } = await seedOrder({
    user,
    planDoc: snapPlan,
    amount,
    snapshot: snapshotFor(snapPlan, amount),
  });
  await Plan.deleteOne({ _id: snapPlan._id });

  const paymentId = `pay_${RUN}_snapshot_deleted`;
  fetchBehaviour = gatewayFor({ orderId, paymentId, amount });
  const { status, body } = await verify(token, signed({ orderId, paymentId }));
  assert.equal(status, 200, JSON.stringify(body));

  const activated = await Membership.findById(membership._id);
  assert.equal(activated.status, 'Active');
  assert.equal(
    activated.endDate.toISOString(),
    addCalendarMonths(activated.startDate, 2).toISOString()
  );
});

// 16c — documented legacy fallback: no snapshot means the live Plan is the only source.
test('legacy payments without a snapshot use the current plan duration', async () => {
  const { user, token } = await signFor(uniqueEmail('legacy fallback'));
  const legacyPlan = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Legacy`,
    durationInMonths: 2,
    price: 1799,
    description: 'Legacy payment',
  });
  const amount = 179900;
  const { membership, orderId } = await seedOrder({ user, planDoc: legacyPlan, amount });
  await Plan.updateOne({ _id: legacyPlan._id }, { $set: { durationInMonths: 3 } });

  const paymentId = `pay_${RUN}_legacy`;
  fetchBehaviour = gatewayFor({ orderId, paymentId, amount });
  const { status } = await verify(token, signed({ orderId, paymentId }));
  assert.equal(status, 200);

  const activated = await Membership.findById(membership._id);
  assert.equal(
    activated.endDate.toISOString(),
    addCalendarMonths(activated.startDate, 3).toISOString(),
    'the live plan is used only when no purchase-time snapshot exists'
  );
});

// 16d — with no snapshot and no plan, no duration can be established. Refuse, never guess.
test('a legacy payment whose plan is deleted is refused without inventing a duration', async () => {
  const { user, token } = await signFor(uniqueEmail('legacy deleted plan'));
  const legacyPlan = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Legacy Deleted`,
    durationInMonths: 1,
    price: 999,
    description: 'Legacy deleted plan',
  });
  const { membership, payment, orderId } = await seedOrder({ user, planDoc: legacyPlan });
  await Plan.deleteOne({ _id: legacyPlan._id });

  const paymentId = `pay_${RUN}_legacy_deleted`;
  fetchBehaviour = gatewayFor({ orderId, paymentId });
  const { status, body } = await verify(token, signed({ orderId, paymentId }));
  assert.equal(status, 409);
  assert.match(body.message, /snapshot|plan/i);

  assert.equal((await Membership.findById(membership._id)).status, 'Pending');
  assert.equal((await Payment.findById(payment._id)).status, 'Created', 'nothing was claimed');
});

// 16e — a corrupt snapshot cannot silently grant a term for a different amount.
test('a snapshot amount that disagrees with the order is refused', async () => {
  const { user, token } = await signFor(uniqueEmail('snapshot amount'));
  const snapPlan = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Amount Snapshot`,
    durationInMonths: 1,
    price: 999,
    description: 'Snapshot amount check',
  });
  const { membership, payment, orderId } = await seedOrder({
    user,
    planDoc: snapPlan,
    snapshot: snapshotFor(snapPlan, 100),
  });

  const paymentId = `pay_${RUN}_snapshot_amount`;
  fetchBehaviour = gatewayFor({ orderId, paymentId });
  const { status, body } = await verify(token, signed({ orderId, paymentId }));
  assert.equal(status, 409);
  assert.match(body.message, /snapshot/i);

  assert.equal((await Membership.findById(membership._id)).status, 'Pending');
  assert.equal((await Payment.findById(payment._id)).status, 'Created', 'nothing was claimed');
});

// 17
test('concurrent verification requests cannot activate twice', async () => {
  const { user, token } = await signFor(uniqueEmail('concurrent'));
  const { membership, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_concurrent`;
  fetchBehaviour = gatewayFor({ orderId, paymentId });
  const body = JSON.stringify(signed({ orderId, paymentId }));
  const fire = () =>
    request('/api/payments/verify', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body });

  const results = await Promise.all([fire(), fire(), fire(), fire()]);
  for (const r of results) assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(results.filter((r) => r.body.activated === true).length, 1, 'exactly one activation');

  assert.equal(await Membership.countDocuments({ userId: user._id, status: 'Active' }), 1);
  assert.equal(await Payment.countDocuments({ razorpayPaymentId: paymentId }), 1);
});

// 18
test('a Razorpay API failure is handled safely', async () => {
  const { user, token } = await signFor(uniqueEmail('gateway down'));
  const { membership, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_down`;
  fetchBehaviour = new Error('gateway unreachable');

  const { status, body } = await verify(token, signed({ orderId, paymentId }));
  assert.equal(status, 502);
  assert.equal(body.success, false);
  assert.ok(!/stack|at .*\.js/i.test(JSON.stringify(body)), 'no internal detail leaked');
  assert.equal((await Membership.findById(membership._id)).status, 'Pending');
});

// 19
test('a database failure does not leave a partially confirmed payment', async () => {
  const { user, token } = await signFor(uniqueEmail('db fail'));
  const { membership, payment, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_dbfail`;
  fetchBehaviour = gatewayFor({ orderId, paymentId });

  // Force the membership update to fail after the payment was claimed.
  const original = Membership.findOneAndUpdate;
  Membership.findOneAndUpdate = async () => {
    throw new Error('simulated database failure');
  };
  let status;
  try {
    ({ status } = await verify(token, signed({ orderId, paymentId })));
  } finally {
    Membership.findOneAndUpdate = original;
  }

  assert.ok(status >= 500, `expected a server error, got ${status}`);
  const stored = await Payment.findById(payment._id);
  assert.notEqual(stored.status, 'Captured', 'the payment was rolled back, not left Captured');
  assert.equal(stored.razorpayPaymentId, undefined);
  assert.equal((await Membership.findById(membership._id)).status, 'Pending');

  // And a retry after the failure recovers cleanly.
  const retry = await verify(token, signed({ orderId, paymentId }));
  assert.equal(retry.status, 200);
  assert.equal(retry.body.activated, true);
});

// 20 — the shared service on its own, the entry point Stage 5's webhook will call.
test('confirmPayment is exported and carries HTTP status through ConfirmationError', async () => {
  assert.equal(typeof confirmPayment, 'function', 'the shared activation entry point exists');
  assert.equal(typeof ConfirmationError, 'function');

  const { user } = await signFor(uniqueEmail('shared service'));
  const { orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_shared`;

  // Unknown order: a typed 404 the caller maps to a response, not a bare throw.
  await assert.rejects(
    () => confirmPayment({ userId: user._id, razorpayOrderId: `order_${RUN}_absent`, razorpayPaymentId: paymentId, gatewayPayment: gatewayFor({ orderId, paymentId }) }),
    (error) => error instanceof ConfirmationError && error.status === 404
  );

  // Direct call activates exactly once, exactly like the endpoint path.
  const first = await confirmPayment({ userId: user._id, razorpayOrderId: orderId, razorpayPaymentId: paymentId, gatewayPayment: gatewayFor({ orderId, paymentId }), provenance: 'test' });
  assert.equal(first.activated, true);
  assert.equal(first.membership.status, 'Active');

  const replay = await confirmPayment({ userId: user._id, razorpayOrderId: orderId, razorpayPaymentId: paymentId, gatewayPayment: gatewayFor({ orderId, paymentId }), provenance: 'test' });
  assert.equal(replay.activated, false, 'the shared function is idempotent on its own');
});

// 21 — the crash window: Payment confirmed, Membership activation interrupted.
// The in-process rollback cannot be suppressed from outside, so the surviving half of a crash
// (a durable Captured claim) is persisted directly, exactly as a dead process would leave it.
test('an interrupted confirmation leaves a Captured payment with a Pending membership', async () => {
  const { user, token } = await signFor(uniqueEmail('crash window'));
  const orderId = `order_${RUN}_crashA`;
  const paymentId = `pay_${RUN}_crashA`;
  const { membership, payment } = await seedOrder({ user, razorpayOrderId: orderId });

  await Payment.updateOne(
    { _id: payment._id },
    { $set: { status: 'Captured', razorpayPaymentId: paymentId, confirmedVia: 'verify' } }
  );
  const captured = await Payment.findById(payment._id);
  assert.equal(captured.status, 'Captured', 'the claim survived');
  assert.equal(captured.razorpayPaymentId, paymentId);
  assert.equal((await Membership.findById(membership._id)).status, 'Pending', 'activation did not');

  // Before recovery, the old behaviour would have answered activated:false forever.
  fetchBehaviour = gatewayFor({ orderId, paymentId });
  const recovery = await verify(token, signed({ orderId, paymentId }));
  assert.equal(recovery.status, 200);
  assert.equal(recovery.body.activated, true, 'the gap is closed by the replay');
  assert.equal((await Membership.findById(membership._id)).status, 'Active');
});

// 22 — the repeated valid verification completes the interrupted activation.
test('a repeated verification recovers a Pending membership left by a crash', async () => {
  const { user, token } = await signFor(uniqueEmail('crash recover'));
  const orderId = `order_${RUN}_crashB`;
  const paymentId = `pay_${RUN}_crashB`;
  const { membership } = await crashAfterClaim({ user, orderId, paymentId });
  fetchBehaviour = gatewayFor({ orderId, paymentId });

  const { status, body } = await verify(token, signed({ orderId, paymentId }));
  assert.equal(status, 200, JSON.stringify(body));
  assert.equal(body.activated, true, 'the replay completed the activation');
  assert.equal(body.membership.status, 'Active');

  const stored = await Membership.findById(membership._id);
  assert.equal(stored.status, 'Active');
  assert.ok(stored.startDate && stored.endDate, 'dates were computed for the recovered row');
});

// 23 — further replays report success without touching the dates again.
test('further replays of a recovered payment do not change membership dates', async () => {
  const { user, token } = await signFor(uniqueEmail('crash replay'));
  const orderId = `order_${RUN}_crashC`;
  const paymentId = `pay_${RUN}_crashC`;
  const { membership } = await crashAfterClaim({ user, orderId, paymentId });
  fetchBehaviour = gatewayFor({ orderId, paymentId });

  const first = await verify(token, signed({ orderId, paymentId }));
  assert.equal(first.body.activated, true);
  const after = await Membership.findById(membership._id);

  for (let i = 0; i < 3; i += 1) {
    const again = await verify(token, signed({ orderId, paymentId }));
    assert.equal(again.status, 200);
    assert.equal(again.body.activated, false, 'an Active membership is never activated again');
  }

  const final = await Membership.findById(membership._id);
  assert.equal(final.startDate.toISOString(), after.startDate.toISOString());
  assert.equal(final.endDate.toISOString(), after.endDate.toISOString());
  assert.equal(await Membership.countDocuments({ userId: user._id, status: 'Active' }), 1);
});

// 24 — racing recoveries produce exactly one activation.
test('concurrent recoveries of a crashed confirmation activate exactly once', async () => {
  const { user, token } = await signFor(uniqueEmail('crash concurrent'));
  const orderId = `order_${RUN}_crashD`;
  const paymentId = `pay_${RUN}_crashD`;
  const { membership } = await crashAfterClaim({ user, orderId, paymentId });
  fetchBehaviour = gatewayFor({ orderId, paymentId });

  const body = JSON.stringify(signed({ orderId, paymentId }));
  const fire = () =>
    request('/api/payments/verify', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body });
  const results = await Promise.all([fire(), fire(), fire(), fire()]);

  for (const r of results) assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(results.filter((r) => r.body.activated === true).length, 1, 'exactly one activation');
  assert.equal(await Membership.countDocuments({ userId: user._id, status: 'Active' }), 1);
  assert.equal((await Membership.findById(membership._id)).status, 'Active');
});

// 25 — invalid or conflicting details cannot trigger the recovery path.
test('invalid or conflicting payment details do not trigger recovery', async () => {
  const { user, token } = await signFor(uniqueEmail('crash invalid'));
  const orderId = `order_${RUN}_crashE`;
  const paymentId = `pay_${RUN}_crashE`;
  const { membership } = await crashAfterClaim({ user, orderId, paymentId });

  // (a) wrong signature — rejected before any gateway call or write.
  fetchBehaviour = gatewayFor({ orderId, paymentId });
  const badSignature = await verify(token, {
    razorpay_order_id: orderId,
    razorpay_payment_id: paymentId,
    razorpay_signature: signCheckoutMessage({ orderId, paymentId, secret: 'not-the-secret' }),
  });
  assert.equal(badSignature.status, 400);
  assert.equal(fetchedIds.length, 0, 'no gateway call without a valid signature');
  assert.equal((await Membership.findById(membership._id)).status, 'Pending');

  // (b) the gateway says the payment is not captured.
  fetchBehaviour = gatewayFor({ orderId, paymentId, status: 'authorized' });
  const uncaptured = await verify(token, signed({ orderId, paymentId }));
  assert.equal(uncaptured.status, 409);
  assert.equal((await Membership.findById(membership._id)).status, 'Pending');

  // (c) a different payment id for this order.
  fetchBehaviour = gatewayFor({ orderId, paymentId });
  const conflicting = await verify(token, signed({ orderId, paymentId: `pay_${RUN}_other` }));
  assert.equal(conflicting.status, 409);
  assert.equal((await Membership.findById(membership._id)).status, 'Pending');

  // (d) another user's order.
  const stranger = await signFor(uniqueEmail('crash stranger'));
  fetchBehaviour = gatewayFor({ orderId, paymentId });
  const foreign = await verify(stranger.token, signed({ orderId, paymentId }));
  assert.equal(foreign.status, 404);
  assert.equal((await Membership.findById(membership._id)).status, 'Pending');

  // (e) the paid amount does not match the stored order.
  fetchBehaviour = gatewayFor({ orderId, paymentId, amount: 100 });
  const underpaid = await verify(token, signed({ orderId, paymentId }));
  assert.equal(underpaid.status, 409);
  assert.equal((await Membership.findById(membership._id)).status, 'Pending');

  assert.equal(await Payment.countDocuments({ razorpayPaymentId: `pay_${RUN}_other` }), 0);
});

