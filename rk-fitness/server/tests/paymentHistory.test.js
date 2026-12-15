// GET /api/payments/history. Read-only endpoint; no Razorpay calls are made.
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const app = require('../server');
const Membership = require('../models/Membership');
const Payment = require('../models/Payment');
const Plan = require('../models/Plan');
const User = require('../models/User');
const { connectTestDb, disconnectTestDb, startServer, stopServer } = require('./helpers');

const TEST_PLAN_PREFIX = 'Payment History Test Plan ';
const TEST_EMAIL_RE = /^test\.payment\.history\./;

let server;
let baseUrl;
let plan;
let deletedPlan;

const RUN = `${Date.now().toString(36)}`;
const uniqueEmail = (label) =>
  `test.payment.history.${RUN}.${String(label).toLowerCase().replace(/[^a-z0-9]+/g, '-')}@example.test`;

const request = async (path, options = {}) => {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};

const ensureUser = async (email) => {
  const existing = await User.findOne({ email });
  if (existing) return existing;
  return User.create({
    name: 'Payment History Tester',
    email,
    phone: '+919999999991',
    passwordHash: 'test-only-no-login',
  });
};

const signFor = async (user) =>
  jwt.sign({ id: user._id.toString(), role: 'user' }, process.env.JWT_SECRET, { expiresIn: '1h' });

const getHistory = (token) =>
  request('/api/payments/history', {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

// Razorpay order ids are unique by index; a per-run counter keeps seeds independent.
let seq = 0;
const seedPayment = (user, overrides = {}) => {
  seq += 1;
  return Payment.create({
    userId: user._id,
    membershipId: new mongoose.Types.ObjectId(),
    planId: plan._id,
    razorpayOrderId: `order_${RUN}_${seq}`,
    razorpayPaymentId: `pay_${RUN}_${seq}`,
    amount: 899900,
    currency: 'INR',
    status: 'Captured',
    ...overrides,
  });
};

const asUser = async (label) => {
  const user = await ensureUser(uniqueEmail(label));
  return { user, token: await signFor(user) };
};

test.before(async () => {
  await connectTestDb();

  plan = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Yearly`,
    durationInMonths: 12,
    price: 8999,
    description: 'Yearly plan',
    benefits: ['Access'],
  });
  deletedPlan = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Orphaned`,
    durationInMonths: 1,
    price: 999,
    description: 'Plan that is deleted after purchase',
  });

  server = await startServer(app);
  baseUrl = server.baseUrl;
});

test.after(async () => {
  const users = await User.find({ email: TEST_EMAIL_RE }).select('_id');
  const ids = users.map((u) => u._id);
  await Payment.deleteMany({ userId: { $in: ids } });
  await Membership.deleteMany({ userId: { $in: ids } });
  await User.deleteMany({ email: TEST_EMAIL_RE });
  await Plan.deleteMany({ name: { $regex: `^${TEST_PLAN_PREFIX}` } });
  await stopServer(server);
  await disconnectTestDb();
});

test('unauthenticated request is rejected with 401', async () => {
  const { status } = await getHistory(null);
  assert.equal(status, 401);
});

test('an invalid token is rejected with 401', async () => {
  const { status } = await getHistory('not-a-real-token');
  assert.equal(status, 401);
});

test('a user with no payments gets an empty array', async () => {
  const { token } = await asUser('empty');
  const { status, body } = await getHistory(token);
  assert.equal(status, 200);
  assert.equal(body.success, true);
  assert.equal(body.count, 0);
  assert.deepEqual(body.payments, []);
});

test('user A sees only user A payments, never user B payments', async () => {
  const a = await asUser('owner a');
  const b = await asUser('owner b');
  const aPayment = await seedPayment(a.user);
  await seedPayment(b.user);
  await seedPayment(b.user);

  const { body } = await getHistory(a.token);
  assert.equal(body.count, 1);
  assert.equal(body.payments[0].id, aPayment._id.toString());

  const bBody = (await getHistory(b.token)).body;
  assert.equal(bBody.count, 2);
  assert.ok(bBody.payments.every((p) => p.id !== aPayment._id.toString()));
});

test('a user id supplied by the client is ignored', async () => {
  const a = await asUser('spoof a');
  const b = await asUser('spoof b');
  await seedPayment(b.user);

  const { status, body } = await request(
    `/api/payments/history?userId=${b.user._id.toString()}`,
    { headers: { Authorization: `Bearer ${(await signFor(a.user))}` } }
  );
  assert.equal(status, 200);
  assert.equal(body.count, 0);
});

test('payments are sorted newest first', async () => {
  const { user, token } = await asUser('sorted');
  const older = await seedPayment(user, { createdAt: new Date('2025-01-01T00:00:00Z') });
  const newer = await seedPayment(user, { createdAt: new Date('2026-01-01T00:00:00Z') });

  const { body } = await getHistory(token);
  assert.equal(body.count, 2);
  assert.equal(body.payments[0].id, newer._id.toString());
  assert.equal(body.payments[1].id, older._id.toString());
});

test('populated plan details are returned', async () => {
  const { user, token } = await asUser('plan details');
  await seedPayment(user);

  const { body } = await getHistory(token);
  assert.deepEqual(body.payments[0].plan, {
    id: plan._id.toString(),
    name: `${TEST_PLAN_PREFIX}Yearly`,
    durationInMonths: 12,
  });
});

test('a deleted plan does not break the response and yields plan: null', async () => {
  const { user, token } = await asUser('orphaned plan');
  await seedPayment(user, { planId: deletedPlan._id });
  await Plan.deleteOne({ _id: deletedPlan._id });

  const { status, body } = await getHistory(token);
  assert.equal(status, 200);
  assert.equal(body.count, 1);
  assert.equal(body.payments[0].plan, null);
});

test('purchase history keeps the snapshot after the plan is renamed and deleted', async () => {
  const { user, token } = await asUser('snapshot history');
  const snapPlan = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Snapshot Six`,
    durationInMonths: 6,
    price: 4999,
    description: 'Snapshot history plan',
  });
  const payment = await seedPayment(user, {
    planId: snapPlan._id,
    planSnapshot: {
      planId: snapPlan._id,
      name: `${TEST_PLAN_PREFIX}Snapshot Six`,
      durationInMonths: 6,
      amount: 899900,
    },
  });

  await Plan.updateOne({ _id: snapPlan._id }, { $set: { name: `${TEST_PLAN_PREFIX}Renamed` } });
  let { body } = await getHistory(token);
  let item = body.payments.find((p) => p.id === payment._id.toString());
  assert.deepEqual(item.plan, {
    id: snapPlan._id.toString(),
    name: `${TEST_PLAN_PREFIX}Snapshot Six`,
    durationInMonths: 6,
  });

  await Plan.deleteOne({ _id: snapPlan._id });
  ({ body } = await getHistory(token));
  item = body.payments.find((p) => p.id === payment._id.toString());
  assert.deepEqual(
    item.plan,
    {
      id: snapPlan._id.toString(),
      name: `${TEST_PLAN_PREFIX}Snapshot Six`,
      durationInMonths: 6,
    },
    'a valid snapshot is not invalidated by plan deletion'
  );
});

test('at most 50 payments are returned', async () => {
  const { user, token } = await asUser('limit');
  const docs = Array.from({ length: 55 }, (_, i) => {
    seq += 1;
    return {
      userId: user._id,
      membershipId: new mongoose.Types.ObjectId(),
      planId: plan._id,
      razorpayOrderId: `order_${RUN}_limit_${i}`,
      amount: 100,
      currency: 'INR',
      status: 'Captured',
      createdAt: new Date(Date.UTC(2025, 0, 1, 0, i)),
    };
  });
  await Payment.insertMany(docs);

  const { body } = await getHistory(token);
  assert.equal(body.payments.length, 50);
  assert.equal(body.count, 50);
});

test('sensitive fields are not exposed', async () => {
  const { user, token } = await asUser('sensitive');
  await seedPayment(user);

  const { body } = await getHistory(token);
  const item = body.payments[0];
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
  const raw = JSON.stringify(body);
  assert.equal(raw.includes('razorpayOrderId'), false);
  assert.equal(raw.includes('passwordHash'), false);
  assert.equal(raw.includes('__v'), false);
});

test('existing payment statuses are preserved', async () => {
  const { user, token } = await asUser('statuses');
  const statuses = ['Created', 'Pending', 'Captured', 'Failed', 'Refunded'];
  for (const status of statuses) await seedPayment(user, { status });

  const { body } = await getHistory(token);
  assert.deepEqual(
    body.payments.map((p) => p.status).sort(),
    [...statuses].sort()
  );
});

test('a reference is returned only when a razorpay payment id exists', async () => {
  const { user, token } = await asUser('reference');
  await seedPayment(user, { razorpayPaymentId: undefined });

  const { body } = await getHistory(token);
  assert.equal(body.payments[0].reference, null);
});

test('database errors follow the existing error-handler behaviour', async (t) => {
  const { token } = await asUser('db error');
  const originalFind = Payment.find;
  Payment.find = () => {
    throw new Error('simulated database failure');
  };
  t.after(() => {
    Payment.find = originalFind;
  });

  const { status, body } = await getHistory(token);
  assert.equal(status, 500);
  assert.equal(body.success, false);
  assert.equal(body.message, 'Internal server error');
  assert.equal(JSON.stringify(body).includes('simulated database failure'), false);
});
