// Demo Mode payment flow: simulation-first provider with server-controlled state,
// synthetic ids, member history labels, idempotent confirmation, failure/cancel/expiry
// handling and strict isolation from Razorpay.
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const app = require('../server');
const Membership = require('../models/Membership');
const Payment = require('../models/Payment');
const Plan = require('../models/Plan');
const User = require('../models/User');
const WebhookEvent = require('../models/WebhookEvent');
const razorpay = require('../config/razorpay');
const { signCheckoutMessage, signWebhookBody } = require('../utils/verifySignature');
const { connectTestDb, disconnectTestDb, startServer, stopServer } = require('./helpers');

const TEST_PLAN_PREFIX = 'Demo Payment Test Plan ';
const TEST_EMAIL_RE = /^test\.demo\./;
const MINUTE = 60 * 1000;
const RUN = `${Date.now().toString(36)}`;

let server;
let baseUrl;
let plan;
let seq = 0;

const request = async (path, options = {}) => {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};

const auth = (token) => (token ? { Authorization: `Bearer ${token}` } : {});

const asUser = async (label) => {
  seq += 1;
  const user = await User.create({
    name: 'Demo Payment Tester',
    email: `test.demo.${RUN}.${String(label).replace(/[^a-z0-9]+/gi, '-')}.${seq}@example.test`,
    phone: '+919999999993',
    passwordHash: 'test-only-no-login',
  });
  const token = jwt.sign({ id: user._id.toString(), role: 'user' }, process.env.JWT_SECRET, {
    expiresIn: '1h',
  });
  return { user, token };
};

const createOrder = (token, body = {}) =>
  request('/api/payments/create-order', {
    method: 'POST',
    headers: auth(token),
    body: JSON.stringify({ planId: plan._id.toString(), ...body }),
  });

const getPending = (token) => request('/api/payments/pending', { headers: auth(token) });

const confirmDemo = (token, orderId, extra = {}) =>
  request('/api/payments/demo/confirm', {
    method: 'POST',
    headers: auth(token),
    body: JSON.stringify({ orderId, ...extra }),
  });

const failDemo = (token, orderId) =>
  request('/api/payments/demo/fail', {
    method: 'POST',
    headers: auth(token),
    body: JSON.stringify({ orderId }),
  });

const cancelPending = (token, membershipId) =>
  request('/api/payments/cancel', {
    method: 'POST',
    headers: auth(token),
    body: JSON.stringify(membershipId ? { membershipId } : {}),
  });

const getHistory = (token) => request('/api/payments/history', { headers: auth(token) });

let gatewayCalls;
const installRejectingGateway = () => {
  gatewayCalls = [];
  razorpay.setClient({
    orders: {
      create: async () => {
        gatewayCalls.push('orders.create');
        throw new Error('Demo Mode must never contact Razorpay');
      },
    },
    payments: {
      fetch: async () => {
        gatewayCalls.push('payments.fetch');
        throw new Error('Demo Mode must never contact Razorpay');
      },
    },
  });
};

const enableDemoEnv = () => {
  process.env.NODE_ENV = 'test';
  process.env.PAYMENT_PROVIDER = 'DEMO';
  process.env.DEMO_PAYMENTS_ENABLED = 'true';
  delete process.env.RAZORPAY_KEY_ID;
  delete process.env.RAZORPAY_KEY_SECRET;
  delete process.env.RAZORPAY_WEBHOOK_SECRET;
};

test.before(async () => {
  await connectTestDb();
  enableDemoEnv();
  await Plan.deleteMany({ name: { $regex: `^${TEST_PLAN_PREFIX}` } });
  plan = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Monthly`,
    durationInMonths: 1,
    price: 999,
    description: 'Demo payment plan',
    benefits: ['Demo gym access'],
  });
  installRejectingGateway();
  server = await startServer(app);
  baseUrl = server.baseUrl;
});

test.after(async () => {
  razorpay.setClient(null);
  const users = await User.find({ email: TEST_EMAIL_RE }).select('_id');
  const ids = users.map((user) => user._id);
  await Payment.deleteMany({ userId: { $in: ids } });
  await Membership.deleteMany({ userId: { $in: ids } });
  await User.deleteMany({ email: TEST_EMAIL_RE });
  await WebhookEvent.deleteMany({ eventId: { $regex: `^evt_demo_test_${RUN}_` } });
  await Plan.deleteMany({ name: { $regex: `^${TEST_PLAN_PREFIX}` } });
  await stopServer(server);
  await disconnectTestDb();
});

test.beforeEach(() => {
  enableDemoEnv();
  installRejectingGateway();
});

test('Demo create-order creates a simulated order without contacting Razorpay', async () => {
  const { user, token } = await asUser('create');
  const { status, body } = await createOrder(token, {
    // Client-supplied money/provider/success hints must be ignored.
    amount: 1,
    price: 1,
    currency: 'USD',
    provider: 'RAZORPAY',
    simulated: false,
    success: true,
    keyId: 'rzp_test_forged',
  });

  assert.equal(status, 201, JSON.stringify(body));
  const order = body.order;
  assert.match(order.id, /^demo_order_[0-9a-f]+$/);
  assert.equal(order.amount, 99900, 'price comes from the DB plan in paise');
  assert.equal(order.currency, 'INR');
  assert.equal(order.planName, `${TEST_PLAN_PREFIX}Monthly`);
  assert.equal(order.provider, 'DEMO');
  assert.equal(order.simulated, true);
  assert.equal('keyId' in order, false, 'Demo orders never expose a Razorpay key id');
  assert.deepEqual(gatewayCalls, []);

  const payment = await Payment.findOne({ membershipId: order.membershipId });
  assert.ok(payment);
  assert.equal(payment.provider, 'DEMO');
  assert.equal(payment.simulated, true);
  assert.equal(payment.demoOrderId, order.id);
  assert.equal(payment.status, 'Created');
  assert.equal(payment.amount, 99900);
  assert.equal(payment.razorpayOrderId, undefined);
  assert.equal(payment.razorpayPaymentId, undefined);
  assert.equal(payment.demoPaymentId, undefined);
  assert.equal(payment.confirmedVia, undefined);
  assert.equal(payment.planSnapshot.name, `${TEST_PLAN_PREFIX}Monthly`);
  assert.equal(payment.planSnapshot.durationInMonths, 1);
  assert.equal(payment.planSnapshot.amount, 99900);
  assert.equal(payment.userId.toString(), user._id.toString());

  const membership = await Membership.findById(order.membershipId);
  assert.equal(membership.status, 'Pending');
  assert.equal(membership.startDate, null);
  assert.equal(membership.endDate, null);

  const pending = await getPending(token);
  assert.equal(pending.status, 200);
  assert.equal(pending.body.pending.provider, 'DEMO');
  assert.equal(pending.body.pending.simulated, true);
  assert.equal(pending.body.pending.canResume, true);
  assert.equal(pending.body.pending.paymentStatus, 'Created');
  assert.equal(pending.body.pending.order.id, order.id);
  assert.equal('keyId' in pending.body.pending.order, false);
  assert.deepEqual(gatewayCalls, []);
});

test('multiple Demo orders coexist even though none has a Razorpay order id', async () => {
  const first = await asUser('concurrent-order-a');
  const second = await asUser('concurrent-order-b');

  const [firstOrder, secondOrder] = await Promise.all([
    createOrder(first.token),
    createOrder(second.token),
  ]);
  assert.equal(firstOrder.status, 201, JSON.stringify(firstOrder.body));
  assert.equal(secondOrder.status, 201, JSON.stringify(secondOrder.body));
  assert.notEqual(firstOrder.body.order.id, secondOrder.body.order.id);

  const payments = await Payment.find({
    userId: { $in: [first.user._id, second.user._id] },
  });
  assert.equal(payments.length, 2);
  assert.ok(payments.every((payment) => payment.provider === 'DEMO' && payment.simulated));
  assert.ok(payments.every((payment) => payment.razorpayOrderId === undefined));
  assert.deepEqual(gatewayCalls, []);
});

test('Demo Mode fails closed unless explicitly enabled outside production', async () => {
  const { user, token } = await asUser('disabled');
  try {
    delete process.env.DEMO_PAYMENTS_ENABLED;
    let res = await createOrder(token);
    assert.equal(res.status, 503);
    assert.match(res.body.message, /Demo Mode is not enabled/);

    process.env.DEMO_PAYMENTS_ENABLED = 'true';
    process.env.NODE_ENV = 'production';
    res = await createOrder(token);
    assert.equal(res.status, 503);
    assert.match(res.body.message, /Demo Mode is not enabled/);

    process.env.NODE_ENV = 'test';
    process.env.PAYMENT_PROVIDER = 'STRIPE';
    res = await createOrder(token);
    assert.equal(res.status, 503);
    assert.match(res.body.message, /configuration is invalid/);

    assert.equal(await Membership.countDocuments({ userId: user._id }), 0);
    assert.equal(await Payment.countDocuments({ userId: user._id }), 0);
    assert.deepEqual(gatewayCalls, []);
  } finally {
    enableDemoEnv();
  }
});

test('Demo confirmation is owner-only, server-controlled and activates exactly once', async () => {
  const owner = await asUser('confirm-owner');
  const other = await asUser('confirm-other');
  const created = await createOrder(owner.token);
  assert.equal(created.status, 201);
  const order = created.body.order;

  const unauthenticated = await request('/api/payments/demo/confirm', {
    method: 'POST',
    body: JSON.stringify({ orderId: order.id }),
  });
  assert.equal(unauthenticated.status, 401);

  const foreign = await confirmDemo(other.token, order.id);
  assert.equal(foreign.status, 404);
  let payment = await Payment.findOne({ demoOrderId: order.id });
  assert.equal(payment.status, 'Created');
  let membership = await Membership.findById(order.membershipId);
  assert.equal(membership.status, 'Pending');

  const confirmed = await confirmDemo(owner.token, order.id, {
    // Forged client hints are ignored: only the server changes payment state.
    success: false,
    status: 'Failed',
    provider: 'RAZORPAY',
    simulated: false,
    amount: 1,
    demoPaymentId: 'demo_pay_forged',
    razorpay_payment_id: 'pay_forged',
  });
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  assert.equal(confirmed.body.success, true);
  assert.equal(confirmed.body.provider, 'DEMO');
  assert.equal(confirmed.body.simulated, true);
  assert.equal(confirmed.body.activated, true);
  assert.equal(confirmed.body.payment.status, 'Captured');
  assert.equal(confirmed.body.payment.provider, 'DEMO');
  assert.equal(confirmed.body.payment.simulated, true);
  assert.match(confirmed.body.payment.demoPaymentId, /^demo_pay_[0-9a-f]+$/);
  assert.equal(confirmed.body.payment.demoPaymentId, confirmed.body.payment.reference);
  assert.equal(confirmed.body.payment.amount, 99900);
  assert.equal(confirmed.body.payment.currency, 'INR');
  assert.equal(confirmed.body.membership.status, 'Active');
  assert.ok(confirmed.body.membership.startDate);
  assert.ok(confirmed.body.membership.endDate);

  payment = await Payment.findById(payment._id);
  assert.equal(payment.status, 'Captured');
  assert.equal(payment.provider, 'DEMO');
  assert.equal(payment.simulated, true);
  assert.equal(payment.confirmedVia, 'demo');
  assert.equal(payment.demoPaymentId, confirmed.body.payment.demoPaymentId);
  assert.equal(payment.razorpayOrderId, undefined);
  assert.equal(payment.razorpayPaymentId, undefined);
  membership = await Membership.findById(order.membershipId);
  assert.equal(membership.status, 'Active');
  const startDate = membership.startDate.getTime();
  const endDate = membership.endDate.getTime();

  const replay = await confirmDemo(owner.token, order.id);
  assert.equal(replay.status, 200);
  assert.equal(replay.body.activated, false);
  assert.equal(replay.body.payment.demoPaymentId, confirmed.body.payment.demoPaymentId);
  const afterReplay = await Membership.findById(order.membershipId);
  assert.equal(afterReplay.startDate.getTime(), startDate);
  assert.equal(afterReplay.endDate.getTime(), endDate);

  const history = await getHistory(owner.token);
  assert.equal(history.status, 200);
  assert.equal(history.body.count, 1);
  const item = history.body.payments[0];
  assert.deepEqual(Object.keys(item).sort(), [
    'amount',
    'createdAt',
    'currency',
    'id',
    'membershipId',
    'plan',
    'provider',
    'reference',
    'simulated',
    'status',
  ]);
  assert.equal(item.provider, 'DEMO');
  assert.equal(item.simulated, true);
  assert.equal(item.reference, confirmed.body.payment.demoPaymentId);
  assert.equal(item.status, 'Captured');
  assert.equal(item.plan.name, `${TEST_PLAN_PREFIX}Monthly`);
  const serializedHistory = JSON.stringify(history.body);
  assert.equal(serializedHistory.includes('demoOrderId'), false);
  assert.equal(serializedHistory.includes(order.id), false);
  assert.equal(serializedHistory.includes('razorpayOrderId'), false);
  assert.equal(serializedHistory.includes('razorpayPaymentId'), false);
  assert.deepEqual(gatewayCalls, []);
});

test('concurrent Demo confirmations activate exactly once', async () => {
  const { token } = await asUser('confirm-race');
  const created = await createOrder(token);
  assert.equal(created.status, 201);
  const order = created.body.order;

  const results = await Promise.all([
    confirmDemo(token, order.id),
    confirmDemo(token, order.id),
  ]);
  for (const result of results) {
    assert.equal(result.status, 200, JSON.stringify(result.body));
  }
  assert.deepEqual(
    results.map((result) => result.body.activated).sort(),
    [false, true]
  );
  const paymentIds = new Set(results.map((result) => result.body.payment.demoPaymentId));
  assert.equal(paymentIds.size, 1, 'one synthetic payment id is issued');
  assert.match([...paymentIds][0], /^demo_pay_/);

  const payments = await Payment.find({ membershipId: order.membershipId });
  assert.equal(payments.length, 1);
  assert.equal(payments[0].status, 'Captured');
  assert.equal(payments[0].confirmedVia, 'demo');
  const memberships = await Membership.find({ _id: order.membershipId });
  assert.equal(memberships.length, 1);
  assert.equal(memberships[0].status, 'Active');
  assert.equal(await Membership.countDocuments({ userId: payments[0].userId, status: 'Active' }), 1);
});

test('failed Demo payment releases the slot, stays auditable and can never activate', async () => {
  const { user, token } = await asUser('failure');
  const other = await asUser('failure-other');
  const created = await createOrder(token);
  assert.equal(created.status, 201);
  const order = created.body.order;

  const foreignFailure = await failDemo(other.token, order.id);
  assert.equal(foreignFailure.status, 404);
  assert.equal((await Payment.findOne({ demoOrderId: order.id })).status, 'Created');

  const failed = await failDemo(token, order.id);
  assert.equal(failed.status, 200, JSON.stringify(failed.body));
  assert.equal(failed.body.provider, 'DEMO');
  assert.equal(failed.body.simulated, true);
  assert.equal(failed.body.failed, true);
  assert.equal(failed.body.payment.status, 'Failed');

  let payment = await Payment.findOne({ demoOrderId: order.id });
  assert.equal(payment.status, 'Failed');
  assert.equal(payment.provider, 'DEMO');
  assert.equal(payment.simulated, true);
  assert.equal(payment.demoPaymentId, undefined);
  assert.equal(payment.razorpayPaymentId, undefined);
  let membership = await Membership.findById(order.membershipId);
  assert.equal(membership.status, 'Expired');
  assert.equal(membership.startDate, null);
  assert.equal(membership.endDate, null);

  const replayFailure = await failDemo(token, order.id);
  assert.equal(replayFailure.status, 200);
  assert.equal((await Payment.findById(payment._id)).status, 'Failed');

  const confirmFailed = await confirmDemo(token, order.id);
  assert.equal(confirmFailed.status, 409);
  payment = await Payment.findById(payment._id);
  membership = await Membership.findById(order.membershipId);
  assert.equal(payment.status, 'Failed');
  assert.equal(membership.status, 'Expired');
  assert.equal(membership.startDate, null);
  assert.equal(membership.endDate, null);

  const replacement = await createOrder(token);
  assert.equal(replacement.status, 201, JSON.stringify(replacement.body));
  assert.notEqual(replacement.body.order.id, order.id);
  assert.equal(await Payment.countDocuments({ userId: user._id }), 2);

  const confirmed = await confirmDemo(token, replacement.body.order.id);
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.body.activated, true);
  const active = await Membership.findById(replacement.body.order.membershipId);
  const activeStart = active.startDate.getTime();
  const activeEnd = active.endDate.getTime();

  const lateFailure = await failDemo(token, replacement.body.order.id);
  assert.equal(lateFailure.status, 409);
  const captured = await Payment.findOne({ demoOrderId: replacement.body.order.id });
  assert.equal(captured.status, 'Captured');
  const stillActive = await Membership.findById(replacement.body.order.membershipId);
  assert.equal(stillActive.status, 'Active');
  assert.equal(stillActive.startDate.getTime(), activeStart);
  assert.equal(stillActive.endDate.getTime(), activeEnd);
  assert.deepEqual(gatewayCalls, []);
});

test('cancelled or expired Demo checkouts cannot be confirmed', async () => {
  const { user, token } = await asUser('cancel-expire');
  const first = await createOrder(token);
  assert.equal(first.status, 201);
  const firstOrder = first.body.order;

  const cancelled = await cancelPending(token, firstOrder.membershipId);
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.cancelled, true);
  let payment = await Payment.findOne({ demoOrderId: firstOrder.id });
  assert.equal(payment.status, 'Created', 'cancellation never rewrites payment history');
  assert.equal(payment.provider, 'DEMO');
  assert.equal(payment.simulated, true);
  let membership = await Membership.findById(firstOrder.membershipId);
  assert.equal(membership.status, 'Expired');
  assert.equal(membership.startDate, null);
  assert.equal(membership.endDate, null);

  const confirmCancelled = await confirmDemo(token, firstOrder.id);
  assert.equal(confirmCancelled.status, 410);
  assert.equal((await Payment.findById(payment._id)).status, 'Created');
  assert.equal((await Membership.findById(firstOrder.membershipId)).status, 'Expired');

  const second = await createOrder(token);
  assert.equal(second.status, 201, JSON.stringify(second.body));
  const secondOrder = second.body.order;
  const secondMembership = await Membership.findById(secondOrder.membershipId);
  await Membership.collection.updateOne(
    { _id: secondMembership._id },
    { $set: { createdAt: new Date(Date.now() - 31 * MINUTE) } }
  );

  const pending = await getPending(token);
  assert.equal(pending.status, 200);
  assert.equal(pending.body.pending, null);
  assert.equal(pending.body.expired, true);
  payment = await Payment.findOne({ demoOrderId: secondOrder.id });
  assert.equal(payment.status, 'Created');
  membership = await Membership.findById(secondOrder.membershipId);
  assert.equal(membership.status, 'Expired');
  assert.equal(membership.startDate, null);
  assert.equal(membership.endDate, null);

  const confirmExpired = await confirmDemo(token, secondOrder.id);
  assert.equal(confirmExpired.status, 410);
  assert.equal((await Payment.findById(payment._id)).status, 'Created');

  const third = await createOrder(token);
  assert.equal(third.status, 201);
  assert.equal(await Membership.countDocuments({ userId: user._id, status: 'Pending' }), 1);
  assert.deepEqual(gatewayCalls, []);
});

test('Demo and Razorpay are isolated and the client cannot switch providers', async () => {
  const demoUser = await asUser('isolation-demo');
  const demoOrderResponse = await createOrder(demoUser.token);
  assert.equal(demoOrderResponse.status, 201);
  const demoOrder = demoOrderResponse.body.order;

  // Demo Mode refuses the Razorpay-only verification endpoint.
  const verifyInDemo = await request('/api/payments/verify', {
    method: 'POST',
    headers: auth(demoUser.token),
    body: JSON.stringify({
      razorpay_order_id: demoOrder.id,
      razorpay_payment_id: 'pay_forged',
      razorpay_signature: 'forged-signature',
    }),
  });
  assert.equal(verifyInDemo.status, 503);
  assert.deepEqual(gatewayCalls, []);

  // Switch the server (not the client) to Razorpay Test Mode.
  const secret = 'demo-isolation-razorpay-secret';
  const isoCalls = [];
  process.env.PAYMENT_PROVIDER = 'razorpay';
  process.env.RAZORPAY_KEY_ID = 'rzp_test_demo_isolation';
  process.env.RAZORPAY_KEY_SECRET = secret;
  razorpay.setClient({
    orders: {
      create: async (args) => {
        isoCalls.push({ type: 'orders.create', args });
        return { id: `order_iso_${RUN}`, amount: args.amount, currency: args.currency };
      },
    },
    payments: {
      fetch: async (paymentId) => {
        isoCalls.push({ type: 'payments.fetch', paymentId });
        return {
          id: paymentId,
          order_id: demoOrder.id,
          amount: 99900,
          currency: 'INR',
          status: 'captured',
        };
      },
    },
  });

  try {
    const demoConfirmBlocked = await confirmDemo(demoUser.token, demoOrder.id);
    assert.equal(demoConfirmBlocked.status, 503);
    const demoFailBlocked = await failDemo(demoUser.token, demoOrder.id);
    assert.equal(demoFailBlocked.status, 503);

    const pending = await getPending(demoUser.token);
    assert.equal(pending.status, 200);
    assert.equal(pending.body.pending.provider, 'DEMO');
    assert.equal(pending.body.pending.simulated, true);
    assert.equal(pending.body.pending.canResume, false);
    assert.equal(pending.body.pending.order, null);
    assert.equal((await Payment.findOne({ demoOrderId: demoOrder.id })).status, 'Created');
    assert.equal((await Membership.findById(demoOrder.membershipId)).status, 'Pending');

    // A correctly signed Razorpay verify request naming a Demo order must not confirm it:
    // there is no Razorpay Payment row for that order id.
    const forgedVerify = await request('/api/payments/verify', {
      method: 'POST',
      headers: auth(demoUser.token),
      body: JSON.stringify({
        razorpay_order_id: demoOrder.id,
        razorpay_payment_id: 'pay_demo_forgery',
        razorpay_signature: signCheckoutMessage({
          orderId: demoOrder.id,
          paymentId: 'pay_demo_forgery',
          secret,
        }),
      }),
    });
    assert.equal(forgedVerify.status, 404);
    const demoPayment = await Payment.findOne({ demoOrderId: demoOrder.id });
    assert.equal(demoPayment.status, 'Created');
    assert.equal(demoPayment.demoPaymentId, undefined);
    assert.equal((await Membership.findById(demoOrder.membershipId)).status, 'Pending');

    // A create-order request asking for DEMO still gets the server-selected Razorpay flow.
    const razorpayUser = await asUser('isolation-razorpay');
    const created = await createOrder(razorpayUser.token, {
      provider: 'DEMO',
      simulated: true,
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.order.provider, 'RAZORPAY');
    assert.equal(created.body.order.simulated, false);
    assert.equal(created.body.order.id, `order_iso_${RUN}`);
    assert.equal(created.body.order.keyId, 'rzp_test_demo_isolation');
    const stored = await Payment.findOne({ membershipId: created.body.order.membershipId });
    assert.equal(stored.provider, 'RAZORPAY');
    assert.equal(stored.simulated, false);
    assert.equal(stored.razorpayOrderId, `order_iso_${RUN}`);
    assert.equal(stored.demoOrderId, undefined);
    assert.equal(stored.demoPaymentId, undefined);
    assert.equal(isoCalls.filter((call) => call.type === 'orders.create').length, 1);
  } finally {
    enableDemoEnv();
    installRejectingGateway();
  }
});

test('health reports the selected provider without secrets', async () => {
  const secretMarker = 'health-secret-marker-not-real';
  process.env.RAZORPAY_KEY_SECRET = secretMarker;
  try {
    const res = await request('/api/health');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.payments, {
      provider: 'DEMO',
      enabled: true,
      simulated: true,
      production: false,
      reason: null,
    });
    assert.equal(JSON.stringify(res.body).includes(secretMarker), false);
  } finally {
    enableDemoEnv();
  }
});

test('Demo confirm and fail validate the order id and never touch unknown records', async () => {
  const owner = await asUser('demo-validation-owner');
  const created = await createOrder(owner.token);
  assert.equal(created.status, 201);
  const demoOrder = created.body.order;

  const unauthenticatedFail = await request('/api/payments/demo/fail', {
    method: 'POST',
    body: JSON.stringify({ orderId: demoOrder.id }),
  });
  assert.equal(unauthenticatedFail.status, 401);

  for (const path of ['/api/payments/demo/confirm', '/api/payments/demo/fail']) {
    for (const body of [{}, { orderId: '' }, { orderId: 123 }, { orderId: 'order_razorpay_like' }]) {
      const invalid = await request(path, {
        method: 'POST',
        headers: auth(owner.token),
        body: JSON.stringify(body),
      });
      assert.equal(invalid.status, 400, `${path} ${JSON.stringify(body)}`);
      assert.equal(invalid.body.success, false);
    }

    const unknown = await request(path, {
      method: 'POST',
      headers: auth(owner.token),
      body: JSON.stringify({ orderId: `demo_order_${RUN}_does_not_exist` }),
    });
    assert.equal(unknown.status, 404, path);
  }

  const payment = await Payment.findOne({ demoOrderId: demoOrder.id });
  assert.equal(payment.status, 'Created');
  assert.equal(payment.demoPaymentId, undefined);
  assert.equal((await Membership.findById(demoOrder.membershipId)).status, 'Pending');
  assert.deepEqual(gatewayCalls, []);
});

test('legacy membership purchase uses the server-selected Demo provider', async () => {
  const { user, token } = await asUser('legacy-purchase');
  const res = await request('/api/memberships/purchase', {
    method: 'POST',
    headers: auth(token),
    body: JSON.stringify({
      planId: plan._id.toString(),
      amount: 1,
      provider: 'RAZORPAY',
      simulated: false,
      status: 'Active',
    }),
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.membership.status, 'Pending');
  assert.equal(res.body.membership.startDate, null);
  assert.equal(res.body.order.provider, 'DEMO');
  assert.equal(res.body.order.simulated, true);
  assert.match(res.body.order.id, /^demo_order_[0-9a-f]+$/);
  assert.equal(res.body.order.amount, 99900);
  assert.equal('keyId' in res.body.order, false);

  const payment = await Payment.findOne({ userId: user._id });
  assert.ok(payment);
  assert.equal(payment.provider, 'DEMO');
  assert.equal(payment.simulated, true);
  assert.equal(payment.demoOrderId, res.body.order.id);
  assert.equal(payment.razorpayOrderId, undefined);
  assert.equal(payment.razorpayPaymentId, undefined);
  assert.equal(payment.status, 'Created');

  const confirmed = await confirmDemo(token, res.body.order.id);
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  assert.equal(confirmed.body.provider, 'DEMO');
  assert.equal(confirmed.body.simulated, true);
  assert.equal(confirmed.body.activated, true);
  assert.equal(confirmed.body.membership.status, 'Active');
  assert.deepEqual(gatewayCalls, []);
});

test('Razorpay webhook deliveries naming Demo orders are ignored and change nothing', async () => {
  const owner = await asUser('webhook-demo-order');
  const created = await createOrder(owner.token);
  assert.equal(created.status, 201);
  const demoOrder = created.body.order;

  const webhookSecret = 'demo-webhook-secret-not-real';
  const webhookCalls = [];
  process.env.PAYMENT_PROVIDER = 'razorpay';
  process.env.RAZORPAY_KEY_ID = 'rzp_test_demo_webhook';
  process.env.RAZORPAY_KEY_SECRET = 'demo-webhook-key-secret-not-real';
  process.env.RAZORPAY_WEBHOOK_SECRET = webhookSecret;
  razorpay.setClient({
    payments: {
      fetch: async (paymentId) => {
        webhookCalls.push(paymentId);
        throw new Error('Webhook must not fetch a payment for a Demo order');
      },
    },
  });

  const deliver = async (label, event) => {
    const rawBody = JSON.stringify(event);
    const response = await fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Razorpay-Signature': signWebhookBody({ rawBody, secret: webhookSecret }),
        'X-Razorpay-Event-Id': `evt_demo_test_${RUN}_${label}`,
      },
      body: rawBody,
    });
    return { status: response.status, body: await response.json() };
  };

  try {
    const events = [
      {
        label: 'captured',
        event: {
          event: 'payment.captured',
          payload: {
            payment: {
              entity: {
                id: 'pay_demo_webhook_forged',
                order_id: demoOrder.id,
                amount: 99900,
                currency: 'INR',
                status: 'captured',
              },
            },
          },
        },
      },
      {
        label: 'failed',
        event: {
          event: 'payment.failed',
          payload: {
            payment: {
              entity: {
                id: 'pay_demo_webhook_forged',
                order_id: demoOrder.id,
                amount: 99900,
                currency: 'INR',
                status: 'failed',
              },
            },
          },
        },
      },
      {
        label: 'refund',
        event: {
          event: 'refund.processed',
          payload: {
            payment: { entity: { id: 'pay_demo_webhook_forged', order_id: demoOrder.id } },
            refund: { entity: { id: 'rfnd_demo_forged', amount: 99900, status: 'processed' } },
          },
        },
      },
    ];

    for (const { label, event } of events) {
      const result = await deliver(label, event);
      assert.equal(result.status, 200, `${label}: ${JSON.stringify(result.body)}`);
      assert.equal(result.body.success, true);
      assert.equal(result.body.status, 'Ignored');
    }

    // Ignored events are still audited under the test's own event ids.
    const auditRows = await WebhookEvent.find({ eventId: { $regex: `^evt_demo_test_${RUN}_` } });
    assert.equal(auditRows.length, 3);
    assert.ok(auditRows.every((row) => row.status === 'Ignored'));

    const payment = await Payment.findOne({ demoOrderId: demoOrder.id });
    assert.equal(payment.status, 'Created');
    assert.equal(payment.provider, 'DEMO');
    assert.equal(payment.simulated, true);
    assert.equal(payment.demoPaymentId, undefined);
    assert.equal(payment.razorpayPaymentId, undefined);
    const membership = await Membership.findById(demoOrder.membershipId);
    assert.equal(membership.status, 'Pending');
    assert.equal(membership.startDate, null);
    assert.equal(membership.endDate, null);
    assert.deepEqual(webhookCalls, []);
  } finally {
    enableDemoEnv();
    installRejectingGateway();
  }
});
