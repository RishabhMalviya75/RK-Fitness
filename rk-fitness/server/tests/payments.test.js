// POST /api/payments/create-order. Razorpay is stubbed: no real gateway call is made.
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const app = require('../server');
const Membership = require('../models/Membership');
const Payment = require('../models/Payment');
const Plan = require('../models/Plan');
const User = require('../models/User');
const razorpay = require('../config/razorpay');
const { connectTestDb, disconnectTestDb, startServer, stopServer } = require('./helpers');

const TEST_PLAN_PREFIX = 'Payment Test Plan ';
const TEST_EMAIL_RE = /^test\.payment\./;
const PASSWORD = 'StrongPass123';

let server;
let baseUrl;
let plan;
let inactivePlan;

// Suffixed per run: a leftover row from an earlier run must never poison a test.
const RUN = `${Date.now().toString(36)}`;
const uniqueEmail = (label) =>
  `test.payment.${RUN}.${String(label).toLowerCase().replace(/[^a-z0-9]+/g, '-')}@example.test`;

const request = async (path, options = {}) => {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};

// Mirrors what the app does: the middleware reloads the user by id from this token.
const ensureUser = async (email) => {
  const existing = await User.findOne({ email });
  if (existing) return existing;
  return User.create({ name: 'Payment Tester', email, phone: '+919999999990', passwordHash: 'test-only-no-login' });
};

const signFor = async (email) => {
  const user = await ensureUser(email);
  return jwt.sign({ id: user._id.toString(), role: 'user' }, process.env.JWT_SECRET, { expiresIn: '1h' });
};

const createOrder = (token, body) =>
  request('/api/payments/create-order', {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: JSON.stringify(body),
  });

// A Razorpay client stub; `calls` records every orders.create argument.
// Order ids are unique per run, mirroring real Razorpay (order ids are unique).
let calls;
let orderSeq = 0;
const stubClient = ({ reject = null } = {}) => {
  calls = [];
  return {
    orders: {
      create: async (args) => {
        calls.push(args);
        if (reject) throw reject;
        orderSeq += 1;
        return { id: `order_${RUN}_${orderSeq}`, amount: args.amount, currency: args.currency };
      },
    },
  };
};

test.before(async () => {
  await connectTestDb();
  await Plan.deleteMany({ name: { $regex: `^${TEST_PLAN_PREFIX}` } });

  plan = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Monthly`,
    durationInMonths: 1,
    price: 999,
    description: 'Paid plan',
    benefits: ['Access'],
  });
  inactivePlan = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Inactive`,
    durationInMonths: 6,
    price: 4999,
    description: 'Inactive plan',
    isActive: false,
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
  process.env.PAYMENT_PROVIDER = 'razorpay';
  process.env.RAZORPAY_KEY_ID = 'rzp_test_stub0000000000001';
  process.env.RAZORPAY_KEY_SECRET = 'payments-test-key-secret-not-real';
  razorpay.setClient(stubClient());
});

test('unauthenticated create-order is rejected with 401', async () => {
  const { status } = await createOrder(null, { planId: plan._id.toString() });
  assert.equal(status, 401);
});

test('a malformed plan id is rejected with 400', async () => {
  const token = await signFor(uniqueEmail('bad id'));
  const { status } = await createOrder(token, { planId: 'not-an-id' });
  assert.equal(status, 400);
  assert.equal(calls.length, 0, 'no order was attempted');
});

test('an inactive or unknown plan is rejected with 404', async () => {
  const token = await signFor(uniqueEmail('inactive plan'));

  const inactive = await createOrder(token, { planId: inactivePlan._id.toString() });
  assert.equal(inactive.status, 404);

  const unknown = await createOrder(token, { planId: '507f1f77bcf86cd799439011' });
  assert.equal(unknown.status, 404);
  assert.equal(calls.length, 0);
});

test('a successful order uses the DB price in paise and persists Payment + Pending Membership', async (t) => {
  const email = uniqueEmail(t.name);
  const token = await signFor(email);
  const user = await User.findOne({ email });

  const { status, body } = await createOrder(token, {
    planId: plan._id.toString(),
    // Must be ignored: the price comes from MongoDB.
    amount: 1,
    price: 1,
    currency: 'USD',
  });

  assert.equal(status, 201);
  assert.equal(body.order.amount, 99900, '999 INR is 99,900 paise');
  assert.equal(body.order.currency, 'INR');
  assert.equal(body.order.keyId, 'rzp_test_stub0000000000001');

  assert.equal(calls.length, 1);
  assert.equal(calls[0].amount, 99900, 'client-supplied amount never reaches Razorpay');
  assert.equal(calls[0].currency, 'INR');
  assert.equal(calls[0].notes.planId, plan._id.toString());

  const payment = await Payment.findOne({ razorpayOrderId: body.order.id });
  assert.ok(payment, 'Payment row persisted');
  assert.equal(payment.status, 'Created');
  assert.equal(payment.amount, 99900);
  assert.equal(payment.currency, 'INR');
  assert.equal(payment.userId.toString(), user._id.toString());
  assert.equal(payment.membershipId.toString(), body.order.membershipId);
  assert.equal(payment.planId.toString(), plan._id.toString());
  assert.equal(payment.planSnapshot.planId.toString(), plan._id.toString());
  assert.equal(payment.planSnapshot.name, `${TEST_PLAN_PREFIX}Monthly`);
  assert.equal(payment.planSnapshot.durationInMonths, 1, 'duration is fixed when the order is created');
  assert.equal(payment.planSnapshot.amount, 99900, 'snapshot amount is the same paise amount');

  const membership = await Membership.findById(body.order.membershipId);
  assert.equal(membership.status, 'Pending');
  assert.equal(membership.startDate, null);
  assert.equal(membership.endDate, null);
});

test('the purchase snapshot is fixed at order time even if the plan is edited afterwards', async (t) => {
  const snapPlan = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Snapshot Six`,
    durationInMonths: 6,
    price: 4999,
    description: 'Snapshot plan',
  });
  const token = await signFor(uniqueEmail(t.name));

  const { status, body } = await createOrder(token, { planId: snapPlan._id.toString() });
  assert.equal(status, 201);
  assert.equal(body.order.amount, 499900);

  await Plan.updateOne(
    { _id: snapPlan._id },
    { $set: { name: `${TEST_PLAN_PREFIX}Renamed`, durationInMonths: 12, price: 1 } }
  );

  const payment = await Payment.findOne({ razorpayOrderId: body.order.id });
  assert.equal(payment.planSnapshot.name, `${TEST_PLAN_PREFIX}Snapshot Six`);
  assert.equal(payment.planSnapshot.durationInMonths, 6, 'a later edit does not rewrite history');
  assert.equal(payment.planSnapshot.amount, 499900, 'the paid amount and snapshot agree');
  assert.equal(payment.amount, 499900);
});

test('a second create-order while one is pending is rejected with 409', async (t) => {
  const token = await signFor(uniqueEmail(t.name));

  const first = await createOrder(token, { planId: plan._id.toString() });
  assert.equal(first.status, 201);

  const second = await createOrder(token, { planId: plan._id.toString() });
  assert.equal(second.status, 409);
  assert.equal(calls.length, 1, 'no second gateway call was made');
});

test('simultaneous create-order requests yield exactly one order', async (t) => {
  const token = await signFor(uniqueEmail(t.name));
  const body = JSON.stringify({ planId: plan._id.toString() });

  const fire = () =>
    request('/api/payments/create-order', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body,
    });

  const results = await Promise.all([fire(), fire()]);
  const statuses = results.map((r) => r.status).sort();
  assert.deepEqual(statuses, [201, 409]);

  const user = await User.findOne({ email: uniqueEmail(t.name) });
  assert.equal(await Membership.countDocuments({ userId: user._id, status: 'Pending' }), 1);
});

test('a Razorpay API failure returns 502 and leaves no orphan Pending row', async (t) => {
  razorpay.setClient(stubClient({ reject: new Error('gateway down') }));
  const email = uniqueEmail(t.name);
  const token = await signFor(email);
  const user = await User.findOne({ email });

  const { status, body } = await createOrder(token, { planId: plan._id.toString() });
  assert.equal(status, 502);
  assert.equal(body.success, false);
  assert.equal(await Membership.countDocuments({ userId: user._id }), 0, 'rolled back');
  assert.equal(await Payment.countDocuments({ userId: user._id }), 0);

  // The rollback must also unblock a retry.
  razorpay.setClient(stubClient());
  const retry = await createOrder(token, { planId: plan._id.toString() });
  assert.equal(retry.status, 201);
});

test('a gateway rejection logs only sanitized Razorpay fields and never the keys', async (t) => {
  const token = await signFor(uniqueEmail(t.name));
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET || 'rzp_test_secret_sentinel_value';
  const authorization = `Basic ${keyId}:${keySecret}`;
  const rejection = Object.assign(new Error(`SDK failure with ${keyId} and ${keySecret}`), {
    statusCode: 400,
    config: { headers: { Authorization: authorization } },
    request: { headers: { authorization } },
    error: {
      code: 'BAD_REQUEST_ERROR',
      description: 'The amount must be at least 100 paise',
      reason: 'reason_marker_too_small',
      field: 'field_marker_amount',
      source: `source_${keySecret}`,
      metadata: { keyId, keySecret, authorization },
    },
  });
  razorpay.setClient(stubClient({ reject: rejection }));

  const lines = [];
  const originalError = console.error;
  console.error = (...args) => {
    lines.push(args.map((arg) => (typeof arg === 'string' ? arg : JSON.stringify(arg))).join(' '));
  };
  let status;
  try {
    ({ status } = await createOrder(token, { planId: plan._id.toString() }));
  } finally {
    console.error = originalError;
  }

  assert.equal(status, 502);
  const output = lines.join('\n');
  assert.match(output, /BAD_REQUEST_ERROR/);
  assert.match(output, /The amount must be at least 100 paise/);
  assert.match(output, /reason_marker_too_small/);
  assert.match(output, /field_marker_amount/);
  assert.match(output, /400/);

  // The key id, key secret, authorization header and non-allowlisted SDK fields must not
  // reach the logs even when they are present on the rejected error object.
  assert.equal(output.includes(keyId), false, 'the key id is not logged');
  assert.equal(output.includes(keySecret), false, 'the key secret is not logged');
  assert.equal(output.includes('Authorization'), false, 'headers are not logged');
  assert.equal(output.includes('authorization'), false, 'headers are not logged');
  assert.equal(output.includes('source_'), false, 'non-allowlisted fields are not logged');
  assert.equal(output.includes('SDK failure'), false, 'the SDK error message is not logged');
});

test('gateway error log truncates long strings and drops non-string fields', async (t) => {
  const token = await signFor(uniqueEmail(t.name));
  const longDescription = 'D'.repeat(350);
  const longCode = 'C'.repeat(350);
  const rejection = {
    // Non-integer / non-string shapes must not pass arbitrary objects into the log.
    statusCode: 'status_marker',
    error: {
      code: longCode,
      description: longDescription,
      reason: { leaked: 'reason_object_marker' },
      field: { leaked: 'field_object_marker' },
    },
  };
  razorpay.setClient(stubClient({ reject: rejection }));

  const lines = [];
  const originalError = console.error;
  console.error = (...args) => {
    lines.push(args.map((arg) => (typeof arg === 'string' ? arg : JSON.stringify(arg))).join(' '));
  };
  let status;
  try {
    ({ status } = await createOrder(token, { planId: plan._id.toString() }));
  } finally {
    console.error = originalError;
  }

  assert.equal(status, 502);
  const output = lines.join('\n');
  assert.equal(output.includes('D'.repeat(300)), true, '300 characters are kept');
  assert.equal(output.includes('D'.repeat(301)), false, 'description is truncated to 300 chars');
  assert.equal(output.includes('C'.repeat(301)), false, 'code is truncated to 300 chars');
  assert.equal(output.includes('status_marker'), false, 'non-integer statusCode is dropped');
  assert.equal(output.includes('reason_object_marker'), false, 'object reason is dropped');
  assert.equal(output.includes('field_object_marker'), false, 'object field is dropped');
});

test('orders are refused when the key is not a Test Mode key', async (t) => {
  const token = await signFor(uniqueEmail(t.name));
  const previous = process.env.RAZORPAY_KEY_ID;
  process.env.RAZORPAY_KEY_ID = 'rzp_live_stub000000000001';

  try {
    const { status } = await createOrder(token, { planId: plan._id.toString() });
    assert.equal(status, 503);
    assert.equal(calls.length, 0, 'no live gateway call was made');
  } finally {
    process.env.RAZORPAY_KEY_ID = previous;
  }
});

test('early renewal (D1): a member with an Active plan may buy again', async (t) => {
  const email = uniqueEmail(t.name);
  const token = await signFor(email);
  const user = await User.findOne({ email });

  const now = new Date();
  const later = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  await Membership.create({
    userId: user._id,
    planId: plan._id,
    status: 'Active',
    startDate: now,
    endDate: later,
  });

  const { status, body } = await createOrder(token, { planId: plan._id.toString() });
  assert.equal(status, 201, 'an Active membership does not block an early renewal');

  const pending = await Membership.findById(body.order.membershipId);
  assert.equal(pending.status, 'Pending');
  assert.equal(pending.startDate, null, 'dates are set only once payment is verified');

  // The existing Active row is untouched.
  assert.equal(await Membership.countDocuments({ userId: user._id, status: 'Active' }), 1);
});

test('a zero-priced plan is rejected rather than creating a zero order', async (t) => {
  const freePlan = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Free`,
    durationInMonths: 1,
    price: 0,
    description: 'Free plan',
  });

  const token = await signFor(uniqueEmail(t.name));
  const { status } = await createOrder(token, { planId: freePlan._id.toString() });
  assert.equal(status, 400);
  assert.equal(calls.length, 0);
});
