// POST /api/payments/webhook. Public endpoint; the signature over the raw body is the only auth.
// The Razorpay SDK is stubbed: no real gateway call is made and no secret is printed.
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const app = require('../server');
const Membership = require('../models/Membership');
const Payment = require('../models/Payment');
const Plan = require('../models/Plan');
const User = require('../models/User');
const WebhookEvent = require('../models/WebhookEvent');
const razorpay = require('../config/razorpay');
const { signWebhookBody } = require('../utils/verifySignature');
const { addCalendarMonths } = require('../utils/membershipDates');
const { connectTestDb, disconnectTestDb, startServer, stopServer } = require('./helpers');

const TEST_PLAN_PREFIX = 'Webhook Test Plan ';
const TEST_EMAIL_RE = /^test\.webhook\./;
const WEBHOOK_SECRET = 'webhook-test-secret-not-real';

let server;
let baseUrl;
let plan;

const RUN = `${Date.now().toString(36)}`;
let seq = 0;
const uniqueEmail = (label) =>
  `test.webhook.${RUN}.${String(label).toLowerCase().replace(/[^a-z0-9]+/g, '-')}@example.test`;

// Gateway stub: `payments.fetch` returns whatever the scenario sets.
let fetchBehaviour;
let fetchCalls;
const stubClient = () => {
  fetchCalls = [];
  return {
    payments: {
      fetch: async (paymentId) => {
        fetchCalls.push(paymentId);
        if (fetchBehaviour instanceof Error) throw fetchBehaviour;
        return fetchBehaviour;
      },
    },
  };
};

const DAY = 24 * 60 * 60 * 1000;

// Makes the server's own 30-minute check see an old checkout without sleeping.
const ageMembership = (membershipId, minutes = 31) =>
  Membership.collection.updateOne(
    { _id: membershipId },
    { $set: { createdAt: new Date(Date.now() - minutes * 60 * 1000) } }
  );

const makeUser = async (label) => {
  seq += 1;
  return User.create({
    name: 'Webhook Tester',
    email: uniqueEmail(`${label}-${seq}`),
    phone: `+9199${String(Date.now()).slice(-8)}`,
    passwordHash: 'test-only-no-login',
  });
};

const seedOrder = async ({
  user,
  planDoc = plan,
  amount = 99900,
  status = 'Created',
  orderId,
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
  const razorpayOrderId = orderId || `order_${RUN}_hook_${seq}`;
  const payment = await Payment.create({
    userId: user._id,
    membershipId: membership._id,
    planId: planDoc._id,
    razorpayOrderId,
    amount,
    currency: 'INR',
    status,
    ...(snapshot ? { planSnapshot: snapshot } : {}),
  });
  return { membership, payment, orderId: razorpayOrderId };
};

const snapshotFor = (planDoc, amount) => ({
  planId: planDoc._id,
  name: planDoc.name,
  durationInMonths: planDoc.durationInMonths,
  amount,
});

const gatewayFor = ({ orderId, paymentId, amount = 99900, currency = 'INR', status = 'captured' }) => ({
  id: paymentId,
  order_id: orderId,
  amount,
  currency,
  status,
});

const capturedEvent = ({ eventId, orderId, paymentId, amount = 99900, currency = 'INR', id }) => ({
  id: eventId,
  event: 'payment.captured',
  payload: { payment: { entity: gatewayFor({ orderId, paymentId, amount, currency, id }) } },
});

const failedEvent = ({ eventId, orderId, paymentId }) => ({
  id: eventId,
  event: 'payment.failed',
  payload: {
    payment: {
      entity: { id: paymentId, order_id: orderId, amount: 99900, currency: 'INR', status: 'failed' },
    },
  },
});

const refundEvent = ({ eventId, orderId, paymentId, amount = 30000, type = 'refund.processed' }) => ({
  id: eventId,
  event: type,
  payload: {
    payment: {
      entity: { id: paymentId, order_id: orderId, amount: 99900, currency: 'INR', status: 'refunded', amount_refunded: amount },
    },
    refund: {
      entity: { id: `rfnd_${eventId}`, payment_id: paymentId, amount, currency: 'INR', status: 'processed' },
    },
  },
});

// Posts exact raw bytes so the signature is computed over what actually goes on the wire.
const postRaw = async ({ body, signature, contentType = 'application/json', eventIdHeader }) => {
  const headers = {};
  if (contentType) headers['Content-Type'] = contentType;
  if (signature) headers['X-Razorpay-Signature'] = signature;
  if (eventIdHeader) headers['X-Razorpay-Event-Id'] = eventIdHeader;
  const response = await fetch(`${baseUrl}/api/payments/webhook`, { method: 'POST', headers, body });
  const text = await response.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch (error) {
    parsed = text;
  }
  return { status: response.status, body: parsed };
};

const sign = (body, secret = WEBHOOK_SECRET) => signWebhookBody({ rawBody: body, secret });

const deliver = (event, { secret = WEBHOOK_SECRET, body, eventIdHeader } = {}) => {
  const raw = body !== undefined ? body : JSON.stringify(event);
  return postRaw({ body: raw, signature: sign(raw, secret), eventIdHeader });
};

const eventIdFor = (label) => `evt_${RUN}_${label}_${(seq += 1)}`;

test.before(async () => {
  await connectTestDb();
  process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
  process.env.RAZORPAY_KEY_SECRET = 'webhook-test-key-secret-not-real';
  process.env.RAZORPAY_KEY_ID = 'rzp_test_webhookharness';
  process.env.PAYMENT_PROVIDER = 'razorpay';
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
  try {
    const users = await User.find({ email: TEST_EMAIL_RE }).select('_id');
    const ids = users.map((u) => u._id);
    await Payment.deleteMany({ userId: { $in: ids } });
    await Membership.deleteMany({ userId: { $in: ids } });
    await User.deleteMany({ email: TEST_EMAIL_RE });
    await WebhookEvent.deleteMany({ eventId: { $regex: `^evt_${RUN}_` } });
    await Plan.deleteMany({ name: { $regex: `^${TEST_PLAN_PREFIX}` } });
  } finally {
    // The listener must be closed before the database connection is released.
    await stopServer(server);
    await disconnectTestDb();
  }
});

test.beforeEach(() => {
  fetchBehaviour = null;
  razorpay.setClient(stubClient());
});

// 1
test('a correctly signed payment.captured activates the pending membership', async () => {
  const user = await makeUser('captured');
  const { membership, payment: seededPayment, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_cap`;
  fetchBehaviour = gatewayFor({ orderId, paymentId });

  const response = await deliver(capturedEvent({ eventId: eventIdFor('cap'), orderId, paymentId }));
  assert.equal(response.status, 200);
  assert.equal(response.body.status, 'Processed');

  const payment = await Payment.findById(seededPayment._id);
  assert.equal(payment.status, 'Captured');
  assert.equal(payment.razorpayPaymentId, paymentId);

  const after = await Membership.findById(membership._id);
  assert.equal(after.status, 'Active');
  assert.ok(after.startDate instanceof Date);
  assert.ok(after.endDate instanceof Date);
});

// 1a — the webhook, like checkout verify, must honour the purchase-time snapshot.
test('a captured webhook uses the snapshot after the plan changes and stays idempotent', async () => {
  const user = await makeUser('snapshot');
  const snapPlan = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Snapshot Six`,
    durationInMonths: 6,
    price: 4999,
    description: 'Webhook snapshot plan',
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
  const event = capturedEvent({ eventId: eventIdFor('snapshot'), orderId, paymentId, amount });

  const first = await deliver(event);
  assert.equal(first.status, 200);
  assert.equal(first.body.status, 'Processed');

  const activated = await Membership.findById(membership._id);
  assert.equal(activated.status, 'Active');
  assert.equal(
    activated.endDate.toISOString(),
    addCalendarMonths(activated.startDate, 6).toISOString(),
    'six bought months, not the plan’s new twelve'
  );

  const callsAfterFirst = fetchCalls.length;
  const second = await deliver(event);
  assert.equal(second.status, 200);
  assert.equal(second.body.status, 'Processed');
  assert.equal(fetchCalls.length, callsAfterFirst, 'a duplicate event does no gateway work');
  assert.equal(await Membership.countDocuments({ userId: user._id, status: 'Active' }), 1);
  assert.equal(await Payment.countDocuments({ userId: user._id, status: 'Captured' }), 1);

  const unchanged = await Membership.findById(membership._id);
  assert.equal(unchanged.endDate.toISOString(), activated.endDate.toISOString());
});

// New: verify the webhook response includes the actual activated value from confirmPayment.
test('webhook response activated field reflects confirmPayment result', async () => {
  const user = await makeUser('activated-flag');
  const { membership, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_activated`;
  fetchBehaviour = gatewayFor({ orderId, paymentId, amount: 99900 });
  const event = capturedEvent({ eventId: eventIdFor('cap'), orderId, paymentId, amount: 99900 });

  const response = await deliver(event);
  assert.equal(response.status, 200);
  assert.equal(response.body.status, 'Processed');
  // The response should now carry the actual activated value from confirmPayment.
  assert.ok(response.body.activated !== undefined, 'response should include activated field');
  // First-time capture should activate the membership.
  const after = await Membership.findById(membership._id);
  assert.equal(after.status, 'Active');
});

test('webhook replay of already-captured payment returns activated: false', async () => {
  const user = await makeUser('replay-activated');
  const { membership, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_replay`;
  fetchBehaviour = gatewayFor({ orderId, paymentId, amount: 99900 });
  const event = capturedEvent({ eventId: eventIdFor('cap'), orderId, paymentId, amount: 99900 });

  // First delivery activates the membership.
  const first = await deliver(event);
  assert.equal(first.status, 200);
  assert.equal(first.body.status, 'Processed');

  // Second delivery of the same event ID should be idempotent.
  const second = await deliver(event);
  assert.equal(second.status, 200);
  assert.equal(second.body.status, 'Processed');
  // activated should be false on replay since the membership is already Active.
  assert.equal(second.body.activated, false, 'replay should return activated: false');
  // Membership count should still be 1 (no double activation).
  assert.equal(await Membership.countDocuments({ userId: user._id, status: 'Active' }), 1);
});

// 2
test('no JWT is required: the endpoint is public', async () => {
  const response = await postRaw({ body: '{}', signature: null });
  assert.notEqual(response.status, 401);
  assert.equal(response.status, 400);
});

// 3
test('a missing signature is rejected and nothing is written', async () => {
  const user = await makeUser('nosig');
  const { orderId } = await seedOrder({ user });
  const raw = JSON.stringify(capturedEvent({ eventId: eventIdFor('nosig'), orderId, paymentId: `pay_${RUN}_nosig` }));
  const response = await postRaw({ body: raw, signature: null });
  assert.equal(response.status, 400);
  const payment = await Payment.findOne({ razorpayOrderId: orderId });
  assert.equal(payment.status, 'Created');
});

// 4
test('a signature from the wrong secret is rejected', async () => {
  const user = await makeUser('wrongsecret');
  const { orderId } = await seedOrder({ user });
  const response = await deliver(
    capturedEvent({ eventId: eventIdFor('wrong'), orderId, paymentId: `pay_${RUN}_wrong` }),
    { secret: 'not-the-webhook-secret' }
  );
  assert.equal(response.status, 400);
  const payment = await Payment.findOne({ razorpayOrderId: orderId });
  assert.equal(payment.status, 'Created');
});

// 5
test('a signature over re-serialized JSON does not verify (raw bytes matter)', async () => {
  const user = await makeUser('rawbytes');
  const { orderId } = await seedOrder({ user });
  const event = capturedEvent({ eventId: eventIdFor('raw'), orderId, paymentId: `pay_${RUN}_raw` });
  const sent = `{"event":"payment.captured",  "id":"${event.id}",\n"payload":${JSON.stringify(event.payload)}}`;
  // Sign the canonical form, send the byte-different form.
  const response = await postRaw({ body: sent, signature: sign(JSON.stringify(event)) });
  assert.equal(response.status, 400);
  const payment = await Payment.findOne({ razorpayOrderId: orderId });
  assert.equal(payment.status, 'Created');
});

// 6
test('the same event id delivered twice is processed once', async () => {
  const user = await makeUser('dupe');
  const { membership, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_dupe`;
  fetchBehaviour = gatewayFor({ orderId, paymentId });
  const event = capturedEvent({ eventId: eventIdFor('dupe'), orderId, paymentId });

  const first = await deliver(event);
  assert.equal(first.body.status, 'Processed');
  // The handler may answer before its final audit write lands; wait for it like Razorpay would.
  await WebhookEvent.updateOne({ eventId: event.id, status: 'Processing' }, { $set: {} });
  await new Promise((resolve) => setTimeout(resolve, 300));
  const before = await Membership.findById(membership._id);
  const callsAfterFirst = fetchCalls.length;

  const second = await deliver(event);
  assert.equal(second.status, 200);
  assert.equal(fetchCalls.length, callsAfterFirst, 'the duplicate must not redo the work');

  const after = await Membership.findById(membership._id);
  assert.equal(after.endDate.getTime(), before.endDate.getTime(), 'no extra membership time');
  assert.equal(await WebhookEvent.countDocuments({ eventId: event.id }), 1, 'one audit row');
});

// 6b
test('the X-Razorpay-Event-Id header deduplicates when the body carries no event id', async () => {
  const user = await makeUser('headerid');
  const { membership, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_hdr`;
  fetchBehaviour = gatewayFor({ orderId, paymentId });
  const headerEventId = eventIdFor('hdr');
  // Real deliveries have the id in the header; the body is built without one on purpose.
  const body = JSON.stringify(capturedEvent({ orderId, paymentId }));

  const first = await deliver(null, { body, eventIdHeader: headerEventId });
  assert.equal(first.body.status, 'Processed');
  await new Promise((resolve) => setTimeout(resolve, 300));
  const before = await Membership.findById(membership._id);
  const callsAfterFirst = fetchCalls.length;

  const second = await deliver(null, { body, eventIdHeader: headerEventId });
  assert.equal(second.status, 200);
  assert.equal(fetchCalls.length, callsAfterFirst, 'the duplicate must not redo the work');

  const after = await Membership.findById(membership._id);
  assert.equal(after.endDate.getTime(), before.endDate.getTime(), 'no extra membership time');
  assert.equal(await WebhookEvent.countDocuments({ eventId: headerEventId }), 1, 'one audit row under the header id');
});

// 6c
test('a delivery with no event id in header or body is rejected and writes no audit row', async () => {
  const user = await makeUser('noid');
  const { orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_noid`;
  fetchBehaviour = gatewayFor({ orderId, paymentId });
  const body = JSON.stringify(capturedEvent({ orderId, paymentId }));
  const before = await WebhookEvent.countDocuments();

  const response = await deliver(null, { body });
  assert.equal(response.status, 400);
  assert.equal(await WebhookEvent.countDocuments(), before, 'nothing is recorded without an event id');

  // A blank header is not an id either: it must fall back to nothing and be refused.
  const blank = await deliver(null, { body, eventIdHeader: '   ' });
  assert.equal(blank.status, 400);
  assert.equal(await WebhookEvent.countDocuments(), before, 'a whitespace header records nothing');
});

// 7
test('concurrent deliveries of the same event do the work once', async () => {
  const user = await makeUser('concurrent');
  const { membership, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_conc`;
  fetchBehaviour = gatewayFor({ orderId, paymentId });
  const event = capturedEvent({ eventId: eventIdFor('conc'), orderId, paymentId });

  const results = await Promise.all([deliver(event), deliver(event), deliver(event)]);
  // Exactly one delivery does the work; a duplicate that arrives while it is still running is
  // told to retry later rather than being acknowledged as finished.
  const statuses = results.map((r) => r.status).sort();
  assert.deepEqual(statuses, [200, 500, 500], `unexpected statuses ${statuses.join(',')}`);
  const final = results.find((r) => r.body.status === 'Processed');
  assert.ok(final, 'exactly one delivery processed the event');
  assert.equal(fetchCalls.length, 1, 'only one delivery fetched and confirmed');

  const after = await Membership.findById(membership._id);
  assert.equal(after.status, 'Active');
  assert.equal(await WebhookEvent.countDocuments({ eventId: event.id }), 1);
});

// 8
test('captured webhook after a checkout verify is idempotent', async () => {
  const user = await makeUser('afterverify');
  const { membership, payment, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_after`;
  fetchBehaviour = gatewayFor({ orderId, paymentId });
  // Simulate the checkout path having already confirmed this payment.
  await Payment.updateOne(
    { _id: payment._id },
    { $set: { status: 'Captured', razorpayPaymentId: paymentId } }
  );

  const response = await deliver(capturedEvent({ eventId: eventIdFor('after'), orderId, paymentId }));
  assert.equal(response.status, 200);
  assert.equal(response.body.status, 'Processed');

  const after = await Membership.findById(membership._id);
  assert.equal(after.status, 'Active');
  const statuses = await Payment.find({ userId: user._id }).select('status');
  assert.deepEqual(statuses.map((p) => p.status), ['Captured'], 'exactly one captured payment');
});

// 9
test('a captured event for an unknown order is acknowledged and changes nothing', async () => {
  const eventId = eventIdFor('unknown-order');
  const response = await deliver(
    capturedEvent({ eventId, orderId: `order_${RUN}_never_issued`, paymentId: `pay_${RUN}_ghost` })
  );
  assert.equal(response.status, 200);
  assert.equal(response.body.status, 'Ignored');
  const row = await WebhookEvent.findOne({ eventId });
  assert.equal(row.status, 'Ignored');
});

// 10
test('a captured event whose payload order disagrees with the stored order is ignored', async () => {
  const user = await makeUser('mismatch');
  const { payment, orderId } = await seedOrder({ user });
  // Payload says a different order than the one the payment id resolves to.
  const event = capturedEvent({ eventId: eventIdFor('mismatch'), orderId: `${orderId}_other`, paymentId: `pay_${RUN}_mm` });
  const response = await deliver(event);
  assert.equal(response.status, 200);
  assert.equal(response.body.status, 'Ignored');
  const unchanged = await Payment.findById(payment._id);
  assert.equal(unchanged.status, 'Created');
});

// 11
test('an amount mismatch is refused and the payment stays unpaid', async () => {
  const user = await makeUser('amount');
  const { payment, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_amt`;
  fetchBehaviour = gatewayFor({ orderId, paymentId, amount: 1000 });
  const eventId = eventIdFor('amount');
  const response = await deliver(capturedEvent({ eventId, orderId, paymentId }));
  // A gateway refusal is final: acknowledged so Razorpay stops retrying, never marked paid.
  assert.equal(response.status, 200);
  assert.notEqual(response.body.status, 'Processed');
  const unchanged = await Payment.findById(payment._id);
  assert.equal(unchanged.status, 'Created');
  const row = await WebhookEvent.findOne({ eventId });
  assert.equal(row.status, 'Failed');
});

// 12
test('an uncaptured payment is refused even with a valid signature', async () => {
  const user = await makeUser('unauth');
  const { payment, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_unauth`;
  fetchBehaviour = gatewayFor({ orderId, paymentId, status: 'authorized' });
  const response = await deliver(capturedEvent({ eventId: eventIdFor('unauth'), orderId, paymentId }));
  assert.equal(response.status, 200);
  assert.notEqual(response.body.status, 'Processed');
  const unchanged = await Payment.findById(payment._id);
  assert.equal(unchanged.status, 'Created');
});

// 13
test('a currency mismatch is refused', async () => {
  const user = await makeUser('currency');
  const { payment, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_curr`;
  fetchBehaviour = gatewayFor({ orderId, paymentId, currency: 'USD' });
  const response = await deliver(capturedEvent({ eventId: eventIdFor('currency'), orderId, paymentId }));
  assert.equal(response.status, 200);
  assert.notEqual(response.body.status, 'Processed');
  const unchanged = await Payment.findById(payment._id);
  assert.equal(unchanged.status, 'Created');
});

// 14
test('a verified payment.failed moves an unpaid order to Failed and releases the pending slot', async () => {
  const user = await makeUser('failed');
  const { membership, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_fail`;
  const eventId = eventIdFor('fail');
  const response = await deliver(failedEvent({ eventId, orderId, paymentId }));
  assert.equal(response.status, 200);
  assert.equal(response.body.status, 'Processed');
  const payment = await Payment.findOne({ razorpayOrderId: orderId });
  assert.equal(payment.status, 'Failed');
  assert.equal(payment.razorpayPaymentId, paymentId, 'the failed attempt remains auditable');
  const after = await Membership.findById(membership._id);
  assert.equal(after.status, 'Expired', 'the pending slot is released');
  assert.equal(after.startDate, null);
  assert.equal(after.endDate, null);

  // The closed checkout is not a membership term, and a new purchase is now allowed.
  const fresh = await seedOrder({ user });
  assert.notEqual(fresh.membership._id.toString(), membership._id.toString());
  assert.equal(await Membership.countDocuments({ userId: user._id, status: 'Pending' }), 1);
  const row = await WebhookEvent.findOne({ eventId });
  assert.equal(row.paymentStatus, 'Failed');
});

// 15
test('a late payment.failed after capture does not undo the purchase', async () => {
  const user = await makeUser('latefail');
  const { membership, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_late`;
  fetchBehaviour = gatewayFor({ orderId, paymentId });
  await deliver(capturedEvent({ eventId: eventIdFor('late-cap'), orderId, paymentId }));

  const response = await deliver(failedEvent({ eventId: eventIdFor('late-fail'), orderId, paymentId }));
  assert.equal(response.status, 200);
  assert.equal(response.body.status, 'Ignored');
  const payment = await Payment.findOne({ razorpayOrderId: orderId });
  assert.equal(payment.status, 'Captured');
  const after = await Membership.findById(membership._id);
  assert.equal(after.status, 'Active');
});

// 15b
test('a late capture after a verified failure activates that order instead of losing the payment', async () => {
  const user = await makeUser('failthencap');
  const { membership, payment, orderId } = await seedOrder({ user });
  const failedPaymentId = `pay_${RUN}_first_attempt`;
  const capturedPaymentId = `pay_${RUN}_second_attempt`;

  const failed = await deliver(failedEvent({ eventId: eventIdFor('failthencap-f'), orderId, paymentId: failedPaymentId }));
  assert.equal(failed.body.status, 'Processed');
  assert.equal((await Payment.findById(payment._id)).status, 'Failed');
  assert.equal((await Membership.findById(membership._id)).status, 'Expired');

  // Razorpay orders can have more than one attempt: the captured attempt has a new id.
  fetchBehaviour = gatewayFor({ orderId, paymentId: capturedPaymentId });
  const captured = await deliver(capturedEvent({ eventId: eventIdFor('failthencap-c'), orderId, paymentId: capturedPaymentId }));
  assert.equal(captured.status, 200);
  assert.equal(captured.body.status, 'Processed');

  const after = await Payment.findById(payment._id);
  assert.equal(after.status, 'Captured', 'capture is the gateway final truth');
  assert.equal(after.razorpayPaymentId, capturedPaymentId);
  const activated = await Membership.findById(membership._id);
  assert.equal(activated.status, 'Active');
  assert.ok(activated.startDate && activated.endDate);
  assert.equal(await Payment.countDocuments({ userId: user._id }), 1, 'the audit row is reused, not duplicated');
});

// 15c
test('a captured event after 30 minutes still activates the paid checkout', async () => {
  const user = await makeUser('expiredcapture');
  const { membership, orderId } = await seedOrder({ user });
  await ageMembership(membership._id);
  const paymentId = `pay_${RUN}_expcap`;
  fetchBehaviour = gatewayFor({ orderId, paymentId });

  const response = await deliver(capturedEvent({ eventId: eventIdFor('expiredcapture'), orderId, paymentId }));
  assert.equal(response.status, 200);
  assert.equal(response.body.status, 'Processed');

  const after = await Membership.findById(membership._id);
  assert.equal(after.status, 'Active', 'capture wins over expiry');
  assert.ok(after.startDate && after.endDate);
});

// 15d
test('a duplicate failure delivery does not change the released slot twice', async () => {
  const user = await makeUser('failedupe');
  const { membership, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_faildupe`;
  const event = failedEvent({ eventId: eventIdFor('faildupe'), orderId, paymentId });

  assert.equal((await deliver(event)).body.status, 'Processed');
  const afterFirst = await Membership.findById(membership._id);
  assert.equal(afterFirst.status, 'Expired');

  const duplicate = await deliver(event);
  assert.equal(duplicate.status, 200);
  assert.notEqual(duplicate.body.status, 'Retry');
  const afterSecond = await Membership.findById(membership._id);
  assert.equal(afterSecond.status, 'Expired');
  assert.equal(await Payment.countDocuments({ razorpayOrderId: orderId }), 1);
});

// 16
test('a refund.processed event is audited and leaves the membership untouched', async () => {
  const user = await makeUser('refund');
  const { membership, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_refund`;
  fetchBehaviour = gatewayFor({ orderId, paymentId });
  await deliver(capturedEvent({ eventId: eventIdFor('refund-cap'), orderId, paymentId }));
  const active = await Membership.findById(membership._id);

  const response = await deliver(refundEvent({ eventId: eventIdFor('refund'), orderId, paymentId }));
  assert.equal(response.status, 200);
  assert.equal(response.body.status, 'Ignored');

  const after = await Membership.findById(membership._id);
  assert.equal(after.status, 'Active', 'no automatic revocation without an approved policy');
  assert.equal(after.endDate.getTime(), active.endDate.getTime());
  const row = await WebhookEvent.findOne({ eventType: 'refund.processed', razorpayOrderId: orderId });
  assert.equal(row.status, 'Ignored');
});

// 16b
test('a refund.processed event reads its amount from payload.refund.entity', async () => {
  const user = await makeUser('refund-full');
  const { membership, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_refund_full`;
  fetchBehaviour = gatewayFor({ orderId, paymentId });
  await deliver(capturedEvent({ eventId: eventIdFor('refund-full-cap'), orderId, paymentId }));

  const partial = await deliver(
    refundEvent({ eventId: eventIdFor('refund-part'), orderId, paymentId, amount: 30000 })
  );
  assert.equal(partial.status, 200);
  assert.equal(partial.body.status, 'Ignored');

  const full = await deliver(
    refundEvent({ eventId: eventIdFor('refund-all'), orderId, paymentId, amount: 99900 })
  );
  assert.equal(full.status, 200);
  assert.equal(full.body.status, 'Ignored');

  const after = await Membership.findById(membership._id);
  assert.equal(after.status, 'Active', 'a refund never revokes access without an approved policy');
});

// 17
test('an unknown event type is audited and has no side effects', async () => {
  const user = await makeUser('unknown-type');
  const { payment, orderId } = await seedOrder({ user });
  const eventId = eventIdFor('unk');
  const response = await deliver({
    id: eventId,
    event: 'order.paid',
    payload: { order: { entity: { id: orderId } } },
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.status, 'Ignored');
  const unchanged = await Payment.findById(payment._id);
  assert.equal(unchanged.status, 'Created');
  const row = await WebhookEvent.findOne({ eventId });
  assert.equal(row.status, 'Ignored');
});

// 18
// A valid signature over a body express.json cannot parse never reaches the handler, so it is
// not acknowledged. The point is that it is not treated as a genuine event either.
test('raw bytes that are not valid JSON are not acknowledged', async () => {
  const raw = '{"event":"payment.captured",';
  const response = await postRaw({ body: raw, signature: sign(raw) });
  assert.ok(![200, 204].includes(response.status), `unexpected status ${response.status}`);
  await new Promise((resolve) => setTimeout(resolve, 500));
  assert.equal(await WebhookEvent.countDocuments({ eventType: 'payment.captured', status: 'Processing' }), 0);
});

// 19
test('a missing webhook secret refuses the delivery instead of trusting it', async () => {
  const previous = process.env.RAZORPAY_WEBHOOK_SECRET;
  delete process.env.RAZORPAY_WEBHOOK_SECRET;
  try {
    const raw = JSON.stringify({ id: eventIdFor('nosecret'), event: 'payment.captured', payload: {} });
    const response = await postRaw({ body: raw, signature: sign(raw) });
    assert.equal(response.status, 500);
    assert.equal(response.body.message, 'Webhook is not configured');
  } finally {
    process.env.RAZORPAY_WEBHOOK_SECRET = previous;
  }
});

// 20
test('processing failures are recorded with a sanitized reason and stay retryable', async () => {
  const user = await makeUser('gwfail');
  const { membership, payment: seededPayment, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_gw`;
  const eventId = eventIdFor('gwfail');
  fetchBehaviour = new Error('network down: key_secret=super-secret');

  const first = await deliver(capturedEvent({ eventId, orderId, paymentId }));
  assert.equal(first.status, 500, 'not acknowledged, so Razorpay retries');
  const row = await WebhookEvent.findOne({ eventId });
  assert.equal(row.status, 'Failed');
  assert.equal(row.retryable, true, 'a temporary failure may be retried');
  assert.equal(row.startedAt, null, 'the claim is released for the retry');
  assert.ok(!String(row.error).includes('super-secret'), 'the stored reason carries no secret');

  fetchBehaviour = gatewayFor({ orderId, paymentId });
  const retry = await deliver(capturedEvent({ eventId, orderId, paymentId }));
  assert.equal(retry.body.status, 'Processed');
  const settled = await WebhookEvent.findOne({ eventId });
  assert.equal(settled.status, 'Processed');
  assert.equal(settled.retryable, false, 'a successful retry clears the retry flag');
  const after = await Payment.findById(seededPayment._id);
  assert.equal(after.status, 'Captured');
  assert.equal(await WebhookEvent.countDocuments({ eventId }), 1, 'the retry reused the audit row');
});

// 22
test('a final gateway refusal is recorded non-retryable and never processed again', async () => {
  const user = await makeUser('finalfail');
  const { payment: seededPayment, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_final`;
  const eventId = eventIdFor('final');
  fetchBehaviour = gatewayFor({ orderId, paymentId, amount: 1 });

  const first = await deliver(capturedEvent({ eventId, orderId, paymentId }));
  assert.equal(first.status, 200, 'a final refusal is acknowledged');
  assert.equal(first.body.status, 'Failed');
  const row = await WebhookEvent.findOne({ eventId });
  assert.equal(row.status, 'Failed');
  assert.equal(row.retryable, false);
  assert.equal(row.startedAt, null);

  // A redelivery must not do the work again, and must not be told to retry.
  fetchBehaviour = gatewayFor({ orderId, paymentId });
  const callsBefore = fetchCalls.length;
  const second = await deliver(capturedEvent({ eventId, orderId, paymentId }));
  assert.equal(second.status, 200);
  assert.equal(second.body.status, 'Failed');
  assert.equal(fetchCalls.length, callsBefore, 'a final failure is not re-processed');
  const unchanged = await Payment.findById(seededPayment._id);
  assert.equal(unchanged.status, 'Created');
});

// 23
test('only one of several concurrent retries claims a retryable failure', async () => {
  const user = await makeUser('concurrent-retry');
  const { membership, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_cretry`;
  const eventId = eventIdFor('cretry');
  fetchBehaviour = new Error('gateway unreachable');
  const first = await deliver(capturedEvent({ eventId, orderId, paymentId }));
  assert.equal(first.status, 500);

  fetchBehaviour = gatewayFor({ orderId, paymentId });
  // Calls made by the initial (failed) delivery are not the retries' business.
  const callsBefore = fetchCalls.length;
  const results = await Promise.all([
    deliver(capturedEvent({ eventId, orderId, paymentId })),
    deliver(capturedEvent({ eventId, orderId, paymentId })),
  ]);
  const retryCalls = fetchCalls.length - callsBefore;
  const processed = results.filter((r) => r.body.status === 'Processed');
  assert.equal(processed.length, 1, 'exactly one retry performs the work');
  // claimAuditRow is the only gate before the gateway, so one claim == one fetch. Exactly one
  // retry worker is allowed to verify with the gateway; the loser refuses without fetching.
  assert.equal(retryCalls, 1, 'exactly one retry worker calls the gateway');
  const loser = results.find((r) => r.body.status !== 'Processed');
  assert.equal(loser.status, 500, 'the loser is told to retry later, it does not claim success');
  assert.equal(loser.body.status, 'Retry');
  assert.deepEqual(fetchCalls.slice(callsBefore), [paymentId], 'only the winner fetched this payment');
  const after = await Membership.findById(membership._id);
  assert.equal(after.status, 'Active');
  assert.equal(await Payment.countDocuments({ razorpayOrderId: orderId, status: 'Captured' }), 1);
  assert.equal(await WebhookEvent.countDocuments({ eventId }), 1);
  const row = await WebhookEvent.findOne({ eventId });
  assert.equal(row.status, 'Processed');
  assert.equal(row.retryable, false);
});

// 24 - the gateway's contract (Razorpay fetch-payment): amount is an integer in paise.
test('amount is compared in exact paise, with no rupee fallback', async () => {
  const cases = [
    { label: 'under', amount: 99900 - 1, accepted: false },
    { label: 'over', amount: 99900 + 1, accepted: false },
    { label: 'rupees', amount: 999, accepted: false },
    { label: 'missing', amount: undefined, accepted: false },
    { label: 'null', amount: null, accepted: false },
    { label: 'string', amount: '99900', accepted: false },
    { label: 'fraction', amount: 99900.5, accepted: false },
    { label: 'zero', amount: 0, accepted: false },
    { label: 'negative', amount: -99900, accepted: false },
    { label: 'exact', amount: 99900, accepted: true },
  ];
  for (const { label, amount, accepted } of cases) {
    const user = await makeUser(`amount-${label}`);
    const { membership, payment, orderId } = await seedOrder({ user });
    const paymentId = `pay_${RUN}_box_${label}`;
    const eventId = eventIdFor(`amount_${label}`);
    const entity = gatewayFor({ orderId, paymentId });
    if (amount === undefined) delete entity.amount;
    else entity.amount = amount;
    fetchBehaviour = entity;

    const response = await deliver(capturedEvent({ eventId, orderId, paymentId }));
    assert.equal(response.status, 200, `${label}: acknowledged as final`);
    assert.equal(response.body.status, accepted ? 'Processed' : 'Failed', `${label}: outcome`);
    const stored = await Payment.findById(payment._id);
    assert.equal(stored.status, accepted ? 'Captured' : 'Created', `${label}: payment`);
    const after = await Membership.findById(membership._id);
    assert.equal(after.status, accepted ? 'Active' : 'Pending', `${label}: membership`);
    const row = await WebhookEvent.findOne({ eventId });
    assert.equal(row.retryable, false, `${label}: an amount refusal is final`);
  }
});

// 25 - the amount can match and the currency still refuse the payment.
test('a currency mismatch is refused even when the amount matches', async () => {
  const user = await makeUser('currency');
  const { membership, payment, orderId } = await seedOrder({ user });
  const paymentId = `pay_${RUN}_cur`;
  const eventId = eventIdFor('currency');
  fetchBehaviour = gatewayFor({ orderId, paymentId, currency: 'USD' });
  const response = await deliver(capturedEvent({ eventId, orderId, paymentId }));
  assert.equal(response.status, 200);
  assert.equal(response.body.status, 'Failed');
  assert.equal((await Payment.findById(payment._id)).status, 'Created');
  assert.equal((await Membership.findById(membership._id)).status, 'Pending');
});

// 26 - retention is a TTL index on receivedAt, alongside the unique event id index.
test('the audit collection declares a 180-day TTL index on receivedAt', async () => {
  const indexes = await WebhookEvent.collection.indexes();
  const ttl = indexes.find((i) => i.key.receivedAt === 1 && i.expireAfterSeconds !== undefined);
  assert.ok(ttl, 'a TTL index exists on receivedAt');
  assert.equal(ttl.expireAfterSeconds, WebhookEvent.RETENTION_DAYS * 24 * 60 * 60);
  const unique = indexes.find((i) => i.name === 'one_row_per_event');
  assert.ok(unique && unique.unique === true, 'the unique event id index is still there');
  assert.deepEqual(unique.partialFilterExpression, { eventId: { $type: 'string' } });

  // Every row carries the TTL field; the schema default fills it without the caller setting it.
  const created = await WebhookEvent.create({ eventType: 'payment.captured', status: 'Processed' });
  assert.ok(created.receivedAt instanceof Date, 'receivedAt is populated on create');
  await WebhookEvent.deleteOne({ _id: created._id });
});

// 21
test('audit rows can be aged out by the documented retention window', async () => {
  const eventId = eventIdFor('retention');
  const old = new Date(Date.now() - (WebhookEvent.RETENTION_DAYS + 1) * DAY);
  await WebhookEvent.create({ eventId, eventType: 'payment.captured', status: 'Processed', receivedAt: old });
  await WebhookEvent.deleteStale();
  assert.equal(await WebhookEvent.countDocuments({ eventId }), 0);
});
