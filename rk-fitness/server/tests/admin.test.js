// Stage 7.3.1 Steps 1-6: /api/admin protection, dashboard metrics, recent activity,
// the paginated admin users, memberships and payments listings.
// Metric assertions are delta-based because the shared test database may contain
// fixtures from other suites; each scenario measures only its own contribution.
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const app = require('../server');
const User = require('../models/User');
const Membership = require('../models/Membership');
const Payment = require('../models/Payment');
const Plan = require('../models/Plan');
const { connectTestDb, disconnectTestDb, startServer, stopServer } = require('./helpers');

const RUN = `${Date.now().toString(36)}`;
const TEST_EMAIL_RE = /^test\.adminapi\./;
const TEST_PLAN_RE = /^Admin API Plan /;
const uniqueEmail = (label) => `test.adminapi.${RUN}.${label}@example.test`;
const DAY = 24 * 60 * 60 * 1000;

let server;
let baseUrl;
let admin;
let member;
let adminToken;
let memberToken;
let seq = 0;

const request = async (path, options = {}) => {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};

const authHeader = (token) => (token ? { Authorization: `Bearer ${token}` } : {});

const createUser = (label, role) =>
  User.create({
    name: `Admin API ${label}`,
    email: uniqueEmail(label),
    phone: role === 'admin' ? '+919999900010' : '+919999900011',
    passwordHash: 'test-only-no-login',
    role,
  });

const createUsers = async (label, count) => {
  const users = [];
  for (let index = 0; index < count; index += 1) {
    users.push(await createUser(`${label}-${index}`, 'user'));
  }
  return users;
};

const createPlan = (label, overrides = {}) =>
  Plan.create({
    name: `Admin API Plan ${RUN} ${label}`,
    durationInMonths: 1,
    price: 999,
    description: 'Admin dashboard test plan',
    ...overrides,
  });

const createMembership = (user, overrides = {}) =>
  Membership.create({
    userId: user._id,
    planId: new mongoose.Types.ObjectId(),
    status: 'Active',
    ...overrides,
  });

const createPayment = (user, overrides = {}) => {
  seq += 1;
  return Payment.create({
    userId: user._id,
    membershipId: new mongoose.Types.ObjectId(),
    planId: new mongoose.Types.ObjectId(),
    razorpayOrderId: `order_adminapi_${RUN}_${seq}`,
    razorpayPaymentId: `pay_adminapi_${RUN}_${seq}`,
    amount: 10000,
    currency: 'INR',
    status: 'Captured',
    ...overrides,
  });
};

const createDemoPayment = (user, overrides = {}) => {
  seq += 1;
  return Payment.create({
    userId: user._id,
    membershipId: new mongoose.Types.ObjectId(),
    planId: new mongoose.Types.ObjectId(),
    provider: 'DEMO',
    simulated: true,
    demoOrderId: `demo_order_adminapi_${RUN}_${seq}`,
    demoPaymentId: `demo_pay_adminapi_${RUN}_${seq}`,
    amount: 10000,
    currency: 'INR',
    status: 'Captured',
    ...overrides,
  });
};

// Native update bypasses Mongoose timestamps so a fixture can sit in a chosen month.
const createPaymentAt = async (user, createdAt, overrides = {}) => {
  const payment = await createPayment(user, overrides);
  await Payment.collection.updateOne({ _id: payment._id }, { $set: { createdAt } });
  return payment;
};

const dashboard = async () => {
  const res = await request('/api/admin/dashboard', { headers: authHeader(adminToken) });
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  return res.body;
};

const metrics = async () => (await dashboard()).metrics;

const adminUsersRequest = (query = '', token = adminToken) =>
  request(`/api/admin/users${query}`, { headers: authHeader(token) });

const adminMembershipsRequest = (query = '', token = adminToken) =>
  request(`/api/admin/memberships${query}`, { headers: authHeader(token) });

const adminPaymentsRequest = (query = '', token = adminToken) =>
  request(`/api/admin/payments${query}`, { headers: authHeader(token) });

const utcMonthKey = (date) =>
  `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;

const expectedMonths = (count = 6) => {
  const now = new Date();
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (count - 1) + index, 1));
    return utcMonthKey(date);
  });
};

const trendMap = async () => {
  const body = await dashboard();
  return new Map(body.revenueTrend.map((entry) => [entry.month, entry.amount]));
};

const trendDelta = (before, after, month) => (after.get(month) || 0) - (before.get(month) || 0);

const cleanupTestData = async () => {
  const users = await User.find({ email: TEST_EMAIL_RE }).select('_id');
  const userIds = users.map((user) => user._id);

  await Payment.deleteMany({
    $or: [
      { userId: { $in: userIds } },
      // Also removes fixtures whose user/plan was intentionally deleted.
      { razorpayOrderId: /^order_adminapi_/ },
    ],
  });
  if (userIds.length > 0) {
    await Membership.deleteMany({ userId: { $in: userIds } });
  }

  const testPlans = await Plan.find({ name: TEST_PLAN_RE }).select('_id');
  if (testPlans.length > 0) {
    await Membership.deleteMany({ planId: { $in: testPlans.map((plan) => plan._id) } });
  }
  await Plan.deleteMany({ name: TEST_PLAN_RE });
  await User.deleteMany({ email: TEST_EMAIL_RE });
};

test.before(async () => {
  await connectTestDb();
  await cleanupTestData();

  admin = await createUser('admin', 'admin');
  member = await createUser('member', 'user');

  adminToken = jwt.sign(
    { id: admin._id.toString(), role: 'admin' },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  memberToken = jwt.sign(
    { id: member._id.toString(), role: 'user' },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  server = await startServer(app);
  baseUrl = server.baseUrl;
});

test.after(async () => {
  await cleanupTestData();
  await stopServer(server);
  await disconnectTestDb();
});

// --- Authorization ---

test('GET /api/admin/dashboard rejects a request with no token', async () => {
  const res = await request('/api/admin/dashboard');
  assert.equal(res.status, 401);
  assert.equal(res.body.success, false);
});

test('GET /api/admin/dashboard rejects an invalid token', async () => {
  const res = await request('/api/admin/dashboard', { headers: authHeader('not.a.token') });
  assert.equal(res.status, 401);
  assert.equal(res.body.success, false);
});

test('GET /api/admin/dashboard forbids an authenticated member', async () => {
  const res = await request('/api/admin/dashboard', { headers: authHeader(memberToken) });
  assert.equal(res.status, 403);
  assert.equal(res.body.success, false);
});

test('GET /api/admin/dashboard returns 200 for an authenticated admin', async () => {
  const res = await request('/api/admin/dashboard', { headers: authHeader(adminToken) });
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
});

test('dashboard response exposes the expected shape', async () => {
  const body = await dashboard();

  assert.deepEqual(Object.keys(body).sort(), [
    'metrics',
    'planDistribution',
    'recentRegistrations',
    'recentTransactions',
    'revenueTrend',
    'success',
  ]);

  assert.deepEqual(Object.keys(body.metrics).sort(), [
    'activeMembers',
    'capturedPayments',
    'currency',
    'expiredMemberships',
    'grossCapturedRevenue',
    'pendingMemberships',
    'simulatedCapturedPayments',
    'simulatedGrossCapturedRevenue',
    'totalMembers',
  ]);

  // Values are real integers even when collections are empty.
  for (const key of [
    'totalMembers',
    'activeMembers',
    'pendingMemberships',
    'expiredMemberships',
    'capturedPayments',
    'grossCapturedRevenue',
    'simulatedCapturedPayments',
    'simulatedGrossCapturedRevenue',
  ]) {
    assert.equal(Number.isInteger(body.metrics[key]), true, `${key} must be an integer`);
    assert.ok(body.metrics[key] >= 0, `${key} must be non-negative`);
  }

  assert.equal(body.metrics.currency, 'INR');
  assert.equal(body.revenueTrend.length, 6);
  assert.ok(Array.isArray(body.planDistribution));
  assert.ok(Array.isArray(body.recentRegistrations));
  assert.ok(Array.isArray(body.recentTransactions));
});

test('a forged admin role claim in a member token does not grant access', async () => {
  const forged = jwt.sign(
    { id: member._id.toString(), role: 'admin' },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  const res = await request('/api/admin/dashboard', { headers: authHeader(forged) });
  assert.equal(res.status, 403, 'database role must override the token claim');
});

test('existing authentication and member routes remain unaffected', async () => {
  const me = await request('/api/auth/me', { headers: authHeader(memberToken) });
  assert.equal(me.status, 200);
  assert.equal(me.body.user.email, member.email);
  assert.equal(me.body.user.role, 'user');

  const profile = await request('/api/users/profile', { headers: authHeader(memberToken) });
  assert.equal(profile.status, 200);

  const publicPlans = await request('/api/plans');
  assert.equal(publicPlans.status, 200);
  assert.equal(publicPlans.body.success, true);
});

// --- Metrics: total members ---

test('totalMembers counts ordinary users and excludes admins', async () => {
  const before = await metrics();
  await createUser('metric-user', 'user');
  const afterUser = await metrics();
  assert.equal(afterUser.totalMembers - before.totalMembers, 1);

  const beforeAdmin = await metrics();
  await createUser('metric-admin', 'admin');
  const afterAdmin = await metrics();
  assert.equal(afterAdmin.totalMembers - beforeAdmin.totalMembers, 0);
});

// --- Metrics: active members ---

test('activeMembers counts a current Active membership once per distinct user', async () => {
  const before = await metrics();
  const user = await createUser('metric-active', 'user');
  const now = Date.now();

  await createMembership(user, {
    status: 'Active',
    startDate: new Date(now - 5 * DAY),
    endDate: new Date(now + 5 * DAY),
  });
  const afterCurrent = await metrics();
  assert.equal(afterCurrent.activeMembers - before.activeMembers, 1);

  // A scheduled renewal for the same user must not add another active member.
  await createMembership(user, {
    status: 'Active',
    startDate: new Date(now + 10 * DAY),
    endDate: new Date(now + 40 * DAY),
  });
  const afterRenewal = await metrics();
  assert.equal(afterRenewal.activeMembers - before.activeMembers, 1);
});

test('activeMembers excludes a future-dated Active renewal', async () => {
  const before = await metrics();
  const user = await createUser('metric-scheduled', 'user');
  const now = Date.now();

  await createMembership(user, {
    status: 'Active',
    startDate: new Date(now + 2 * DAY),
    endDate: new Date(now + 32 * DAY),
  });

  const after = await metrics();
  assert.equal(after.activeMembers - before.activeMembers, 0);
});

test('activeMembers excludes memberships ending at or before now', async () => {
  const before = await metrics();
  const user = await createUser('metric-ended', 'user');
  const end = new Date();

  await createMembership(user, {
    status: 'Active',
    startDate: new Date(end.getTime() - 30 * DAY),
    endDate: end,
  });

  const after = await metrics();
  assert.equal(after.activeMembers - before.activeMembers, 0);
});

// --- Metrics: pending memberships ---

test('pendingMemberships counts Pending records', async () => {
  const before = await metrics();
  const first = await createUser('metric-pending-a', 'user');
  const second = await createUser('metric-pending-b', 'user');

  await createMembership(first, { status: 'Pending', startDate: null, endDate: null });
  await createMembership(second, { status: 'Pending', startDate: null, endDate: null });

  const after = await metrics();
  assert.equal(after.pendingMemberships - before.pendingMemberships, 2);
});

// --- Metrics: expired memberships ---

test('expiredMemberships counts stored Expired and stale Active records', async () => {
  const before = await metrics();
  const stored = await createUser('metric-expired-stored', 'user');
  const stale = await createUser('metric-expired-stale', 'user');
  const earlier = Date.now() - 40 * DAY;

  await createMembership(stored, {
    status: 'Expired',
    startDate: new Date(earlier),
    endDate: new Date(earlier + 30 * DAY),
  });
  await createMembership(stale, {
    status: 'Active',
    startDate: new Date(earlier),
    endDate: new Date(Date.now() - DAY),
  });

  const after = await metrics();
  assert.equal(after.expiredMemberships - before.expiredMemberships, 2);
});

test('expiredMemberships excludes future scheduled Active records', async () => {
  const before = await metrics();
  const user = await createUser('metric-expired-scheduled', 'user');
  const now = Date.now();

  await createMembership(user, {
    status: 'Active',
    startDate: new Date(now + 2 * DAY),
    endDate: new Date(now + 32 * DAY),
  });

  const after = await metrics();
  assert.equal(after.expiredMemberships - before.expiredMemberships, 0);
});

test('dashboard GET does not rewrite a stale Active membership status', async () => {
  const user = await createUser('metric-readonly', 'user');
  const now = Date.now();

  const record = await createMembership(user, {
    status: 'Active',
    startDate: new Date(now - 30 * DAY),
    endDate: new Date(now - DAY),
  });

  await dashboard();

  const stored = await Membership.findById(record._id);
  assert.equal(stored.status, 'Active', 'GET must remain read-only');
});

// --- Metrics: captured payments and revenue ---

test('capturedPayments counts only Captured payments', async () => {
  const before = await metrics();
  const user = await createUser('metric-pay-status', 'user');

  await createPayment(user, { status: 'Captured', amount: 50000 });
  await createPayment(user, { status: 'Created', amount: 100 });
  await createPayment(user, { status: 'Pending', amount: 200 });
  await createPayment(user, { status: 'Failed', amount: 300 });
  await createPayment(user, { status: 'Refunded', amount: 400 });

  const after = await metrics();
  assert.equal(after.capturedPayments - before.capturedPayments, 1);
});

test('grossCapturedRevenue sums Captured amounts in paise and excludes other statuses', async () => {
  const before = await metrics();
  const user = await createUser('metric-revenue', 'user');

  await createPayment(user, { status: 'Captured', amount: 50000 });
  await createPayment(user, { status: 'Captured', amount: 89900 });
  await createPayment(user, { status: 'Created', amount: 555 });
  await createPayment(user, { status: 'Pending', amount: 777 });
  await createPayment(user, { status: 'Failed', amount: 12345 });
  await createPayment(user, { status: 'Refunded', amount: 999 });

  const after = await metrics();
  assert.equal(after.grossCapturedRevenue - before.grossCapturedRevenue, 139900);
  assert.equal(after.capturedPayments - before.capturedPayments, 2);
});

test('grossCapturedRevenue adds nothing when no captured payments exist', async () => {
  const before = await metrics();
  const user = await createUser('metric-revenue-zero', 'user');

  for (const status of ['Created', 'Pending', 'Failed', 'Refunded']) {
    await createPayment(user, { status, amount: 10000 });
  }

  const after = await metrics();
  assert.equal(after.grossCapturedRevenue - before.grossCapturedRevenue, 0);
});

// --- Revenue trend ---

test('revenueTrend returns exactly six chronological UTC months', async () => {
  const body = await dashboard();
  const trend = body.revenueTrend;

  assert.equal(trend.length, 6);
  assert.deepEqual(trend.map((entry) => entry.month), expectedMonths());

  for (const entry of trend) {
    assert.match(entry.month, /^\d{4}-\d{2}$/);
    assert.match(entry.label, /^[A-Z][a-z]{2} \d{4}$/);
    assert.equal(entry.currency, 'INR');
    assert.equal(Number.isInteger(entry.amount), true);
    assert.ok(entry.amount >= 0);
  }

  for (let index = 1; index < trend.length; index += 1) {
    const [previousYear, previousMonth] = trend[index - 1].month.split('-').map(Number);
    const [currentYear, currentMonth] = trend[index].month.split('-').map(Number);
    assert.equal(
      currentYear * 12 + currentMonth,
      previousYear * 12 + previousMonth + 1,
      'months must be consecutive'
    );
  }
});

test('revenueTrend sums captured paise per month, zero-fills, and excludes other rows', async () => {
  const before = await trendMap();
  const user = await createUser('trend-captured', 'user');
  const now = new Date();
  const currentStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const previousStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const twoMonthsAgoStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 1));
  const noCapturedMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 3, 15));
  const outsideWindow = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 7, 15));

  await createPaymentAt(user, currentStart, { status: 'Captured', amount: 11100 });
  await createPaymentAt(user, previousStart, { status: 'Captured', amount: 22200 });
  await createPaymentAt(user, twoMonthsAgoStart, { status: 'Captured', amount: 33300 });
  await createPaymentAt(user, noCapturedMonth, { status: 'Failed', amount: 44400 });
  await createPaymentAt(user, outsideWindow, { status: 'Captured', amount: 55500 });

  const after = await trendMap();
  assert.equal(trendDelta(before, after, utcMonthKey(currentStart)), 11100);
  assert.equal(trendDelta(before, after, utcMonthKey(previousStart)), 22200);
  assert.equal(trendDelta(before, after, utcMonthKey(twoMonthsAgoStart)), 33300);
  assert.equal(
    trendDelta(before, after, utcMonthKey(noCapturedMonth)),
    0,
    'non-Captured payments must not contribute'
  );

  const totalDelta = [...after.keys()].reduce(
    (sum, month) => sum + trendDelta(before, after, month),
    0
  );
  assert.equal(totalDelta, 66600, 'the out-of-window captured payment must be excluded');
});

test('revenueTrend respects UTC month boundaries', async () => {
  const before = await trendMap();
  const user = await createUser('trend-boundary', 'user');
  const now = new Date();
  const currentStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const previousStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const previousEnd = new Date(currentStart.getTime() - 1);

  await createPaymentAt(user, previousStart, { status: 'Captured', amount: 101 });
  await createPaymentAt(user, previousEnd, { status: 'Captured', amount: 202 });
  await createPaymentAt(user, currentStart, { status: 'Captured', amount: 303 });

  const after = await trendMap();
  assert.equal(trendDelta(before, after, utcMonthKey(previousStart)), 303);
  assert.equal(trendDelta(before, after, utcMonthKey(currentStart)), 303);
});

// --- Plan distribution ---

test('planDistribution counts distinct current active users per plan', async () => {
  const plan = await createPlan('distribution-current');
  const first = await createUser('distribution-distinct-a', 'user');
  const second = await createUser('distribution-distinct-b', 'user');
  const now = Date.now();
  const window = {
    status: 'Active',
    startDate: new Date(now - DAY),
    endDate: new Date(now + 30 * DAY),
  };

  await createMembership(first, { ...window, planId: plan._id });
  await createMembership(second, { ...window, planId: plan._id });
  // A duplicate current document for the same user must still count once.
  await createMembership(first, { ...window, planId: plan._id });

  const body = await dashboard();
  const entry = body.planDistribution.find((row) => row.planId === plan._id.toString());
  assert.ok(entry, 'the plan must appear in the distribution');
  assert.equal(entry.name, plan.name);
  assert.equal(entry.durationInMonths, plan.durationInMonths);
  assert.equal(entry.activeMembers, 2);

  for (const row of body.planDistribution) {
    assert.deepEqual(Object.keys(row).sort(), [
      'activeMembers',
      'durationInMonths',
      'name',
      'planId',
    ]);
  }
});

test('planDistribution excludes scheduled, stale and stored Expired memberships', async () => {
  const plan = await createPlan('distribution-excluded');
  const scheduled = await createUser('distribution-scheduled', 'user');
  const stale = await createUser('distribution-stale', 'user');
  const expired = await createUser('distribution-expired', 'user');
  const now = Date.now();

  await createMembership(scheduled, {
    planId: plan._id,
    status: 'Active',
    startDate: new Date(now + 2 * DAY),
    endDate: new Date(now + 32 * DAY),
  });
  await createMembership(stale, {
    planId: plan._id,
    status: 'Active',
    startDate: new Date(now - 30 * DAY),
    endDate: new Date(now - DAY),
  });
  await createMembership(expired, {
    planId: plan._id,
    status: 'Expired',
    startDate: new Date(now - 60 * DAY),
    endDate: new Date(now - 30 * DAY),
  });

  const body = await dashboard();
  assert.equal(
    body.planDistribution.some((row) => row.planId === plan._id.toString()),
    false
  );
});

test('planDistribution handles a missing plan safely', async () => {
  const missingPlanId = new mongoose.Types.ObjectId();
  const first = await createUser('distribution-missing-a', 'user');
  const second = await createUser('distribution-missing-b', 'user');
  const now = Date.now();
  const window = {
    status: 'Active',
    startDate: new Date(now - DAY),
    endDate: new Date(now + DAY),
  };

  await createMembership(first, { ...window, planId: missingPlanId });
  await createMembership(second, { ...window, planId: missingPlanId });

  const body = await dashboard();
  const entry = body.planDistribution.find((row) => row.planId === missingPlanId.toString());
  assert.ok(entry);
  assert.equal(entry.name, 'Plan unavailable');
  assert.equal(entry.durationInMonths, null);
  assert.equal(entry.activeMembers, 2);
});

test('planDistribution sorts by active member count descending', async () => {
  const big = await createPlan('distribution-sort-big');
  const small = await createPlan('distribution-sort-small');
  const users = await createUsers('distribution-sort-user', 3);
  const now = Date.now();
  const window = {
    status: 'Active',
    startDate: new Date(now - DAY),
    endDate: new Date(now + DAY),
  };

  await createMembership(users[0], { ...window, planId: big._id });
  await createMembership(users[1], { ...window, planId: big._id });
  await createMembership(users[2], { ...window, planId: small._id });

  const body = await dashboard();
  const bigIndex = body.planDistribution.findIndex((row) => row.planId === big._id.toString());
  const smallIndex = body.planDistribution.findIndex((row) => row.planId === small._id.toString());
  assert.ok(bigIndex >= 0 && smallIndex >= 0);
  assert.ok(bigIndex < smallIndex);

  for (let index = 1; index < body.planDistribution.length; index += 1) {
    assert.ok(
      body.planDistribution[index - 1].activeMembers >= body.planDistribution[index].activeMembers
    );
  }
});

// --- Recent registrations ---

test('recentRegistrations returns the five newest members and excludes admins', async () => {
  const users = await createUsers('recent-registration', 6);
  const newerAdmin = await createUser('recent-registration-admin', 'admin');

  const body = await dashboard();
  const recent = body.recentRegistrations;

  assert.equal(recent.length, 5);
  const expectedIds = users
    .slice(1)
    .reverse()
    .map((user) => user._id.toString());
  assert.deepEqual(recent.map((entry) => entry.id), expectedIds);
  assert.equal(recent.some((entry) => entry.id === users[0]._id.toString()), false);
  assert.equal(recent.some((entry) => entry.id === newerAdmin._id.toString()), false);
});

test('recentRegistrations summarizes the current membership, not a scheduled renewal', async () => {
  const users = await createUsers('recent-registration-membership', 5);
  const currentPlan = await createPlan('recent-registration-current');
  const renewalPlan = await createPlan('recent-registration-renewal');
  const now = Date.now();

  await createMembership(users[4], {
    planId: currentPlan._id,
    status: 'Active',
    startDate: new Date(now - 10 * DAY),
    endDate: new Date(now + 20 * DAY),
  });
  await createMembership(users[4], {
    planId: renewalPlan._id,
    status: 'Active',
    startDate: new Date(now + 20 * DAY),
    endDate: new Date(now + 80 * DAY),
  });

  const body = await dashboard();
  const withMembership = body.recentRegistrations.find(
    (entry) => entry.id === users[4]._id.toString()
  );
  assert.ok(withMembership);
  assert.deepEqual(withMembership.membership, {
    status: 'Active',
    planName: currentPlan.name,
  });

  const withoutMembership = body.recentRegistrations.find(
    (entry) => entry.id === users[3]._id.toString()
  );
  assert.ok(withoutMembership);
  assert.equal(withoutMembership.membership, null);
});

test('recentRegistrations handles a deleted plan safely', async () => {
  const users = await createUsers('recent-registration-deleted', 5);
  const missingPlanId = new mongoose.Types.ObjectId();
  const now = Date.now();

  await createMembership(users[4], {
    planId: missingPlanId,
    status: 'Active',
    startDate: new Date(now - DAY),
    endDate: new Date(now + DAY),
  });

  const body = await dashboard();
  const entry = body.recentRegistrations.find((row) => row.id === users[4]._id.toString());
  assert.ok(entry);
  assert.deepEqual(entry.membership, { status: 'Active', planName: 'Plan unavailable' });
});

test('recentRegistrations exposes only safe fields', async () => {
  await createUsers('recent-registration-shape', 5);

  const body = await dashboard();
  assert.equal(body.recentRegistrations.length, 5);

  for (const entry of body.recentRegistrations) {
    assert.deepEqual(Object.keys(entry).sort(), ['createdAt', 'id', 'membership', 'name']);
  }

  const serialized = JSON.stringify(body.recentRegistrations);
  assert.equal(serialized.includes('@example.test'), false);
  assert.equal(serialized.includes('passwordHash'), false);
  assert.equal(serialized.includes('phone'), false);
});

// --- Recent transactions ---

test('recentTransactions returns the five newest payments across all statuses', async () => {
  const user = await createUser('recent-transaction', 'user');
  const plan = await createPlan('recent-transaction');
  const statuses = ['Captured', 'Failed', 'Refunded', 'Pending', 'Created', 'Captured'];
  const payments = [];

  for (const status of statuses) {
    payments.push(await createPayment(user, { status, planId: plan._id, amount: 1000 }));
  }

  const body = await dashboard();
  const recent = body.recentTransactions;

  assert.equal(recent.length, 5);
  const expectedIds = payments
    .slice(1)
    .reverse()
    .map((payment) => payment._id.toString());
  assert.deepEqual(recent.map((entry) => entry.id), expectedIds);
  assert.equal(recent.some((entry) => entry.id === payments[0]._id.toString()), false);
});

test('recentTransactions serializes the real member, plan, paise amount and reference', async () => {
  const user = await createUser('recent-transaction-detail', 'user');
  const plan = await createPlan('recent-transaction-detail');
  const payment = await createPayment(user, {
    planId: plan._id,
    status: 'Captured',
    amount: 899900,
    currency: 'INR',
  });

  const body = await dashboard();
  const entry = body.recentTransactions.find((row) => row.id === payment._id.toString());
  assert.ok(entry);

  assert.deepEqual(Object.keys(entry).sort(), [
    'amount',
    'createdAt',
    'currency',
    'id',
    'memberName',
    'planName',
    'provider',
    'reference',
    'simulated',
    'status',
  ]);
  assert.equal(entry.memberName, user.name);
  assert.equal(entry.planName, plan.name);
  assert.equal(entry.amount, 899900);
  assert.equal(entry.currency, 'INR');
  assert.equal(entry.status, 'Captured');
  assert.equal(entry.provider, 'RAZORPAY');
  assert.equal(entry.simulated, false);
  assert.equal(entry.reference, payment.razorpayPaymentId);
  assert.notEqual(entry.reference, payment.razorpayOrderId);

  const serialized = JSON.stringify(entry);
  assert.equal(serialized.includes(payment.razorpayOrderId), false);
  assert.equal(serialized.includes('razorpayOrderId'), false);
  assert.equal(serialized.includes('userId'), false);
  assert.equal(serialized.includes('__v'), false);
});

test('recentTransactions handles a null reference and deleted member/plan safely', async () => {
  seq += 1;
  const payment = await Payment.create({
    userId: new mongoose.Types.ObjectId(),
    membershipId: new mongoose.Types.ObjectId(),
    planId: new mongoose.Types.ObjectId(),
    razorpayOrderId: `order_adminapi_missing_${RUN}_${seq}`,
    amount: 12345,
    currency: 'INR',
    status: 'Failed',
  });

  const body = await dashboard();
  const entry = body.recentTransactions.find((row) => row.id === payment._id.toString());
  assert.ok(entry);
  assert.equal(entry.memberName, 'Member unavailable');
  assert.equal(entry.planName, 'Plan unavailable');
  assert.equal(entry.reference, null);
  assert.equal(entry.amount, 12345);
  assert.equal(entry.currency, 'INR');
  assert.equal(entry.status, 'Failed');
});

test('dashboard reports simulated Demo totals separately and labels recent transactions', async () => {
  const before = await metrics();
  const user = await createUser('demo-dashboard', 'user');
  const plan = await createPlan('demo-dashboard');
  const demo = await createDemoPayment(user, {
    planId: plan._id,
    amount: 25000,
    status: 'Captured',
  });
  const real = await createPayment(user, {
    planId: plan._id,
    amount: 10000,
    status: 'Captured',
  });

  const after = await metrics();
  assert.equal(after.capturedPayments - before.capturedPayments, 2);
  assert.equal(after.grossCapturedRevenue - before.grossCapturedRevenue, 35000);
  assert.equal(after.simulatedCapturedPayments - before.simulatedCapturedPayments, 1);
  assert.equal(
    after.simulatedGrossCapturedRevenue - before.simulatedGrossCapturedRevenue,
    25000
  );

  const body = await dashboard();
  const demoEntry = body.recentTransactions.find((row) => row.id === demo._id.toString());
  assert.ok(demoEntry);
  assert.equal(demoEntry.provider, 'DEMO');
  assert.equal(demoEntry.simulated, true);
  assert.equal(demoEntry.reference, demo.demoPaymentId);
  assert.equal(demoEntry.amount, 25000);
  assert.equal(demoEntry.memberName, user.name);
  assert.equal(demoEntry.planName, plan.name);
  const demoSerialized = JSON.stringify(demoEntry);
  assert.equal(demoSerialized.includes(demo.demoOrderId), false);
  assert.equal(demoSerialized.includes('demoOrderId'), false);
  assert.equal(demoSerialized.includes('demoPaymentId'), false);

  const realEntry = body.recentTransactions.find((row) => row.id === real._id.toString());
  assert.ok(realEntry);
  assert.equal(realEntry.provider, 'RAZORPAY');
  assert.equal(realEntry.simulated, false);
  assert.equal(realEntry.reference, real.razorpayPaymentId);
  assert.equal(realEntry.amount, 10000);
});

// --- Admin users listing ---

test('GET /api/admin/users rejects unauthenticated and non-admin requests', async () => {
  assert.equal((await adminUsersRequest('', null)).status, 401);
  assert.equal((await adminUsersRequest('', memberToken)).status, 403);
});

test('GET /api/admin/users returns a paginated list for an admin', async () => {
  const res = await adminUsersRequest();
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.ok(Array.isArray(res.body.users));
  assert.deepEqual(Object.keys(res.body.pagination).sort(), [
    'limit',
    'page',
    'total',
    'totalPages',
  ]);
  assert.equal(res.body.pagination.page, 1);
  assert.equal(res.body.pagination.limit, 20);
});

test('GET /api/admin/users lists only role user accounts', async () => {
  const regular = await createUser('users-role-member', 'user');
  const adminUser = await createUser('users-role-admin', 'admin');

  const res = await adminUsersRequest(`?search=${encodeURIComponent('users-role')}&limit=100`);
  assert.equal(res.status, 200);
  const ids = res.body.users.map((user) => user.id);
  assert.ok(ids.includes(regular._id.toString()));
  assert.equal(ids.includes(adminUser._id.toString()), false);
});

test('GET /api/admin/users applies default pagination', async () => {
  const users = await createUsers('users-default', 5);

  const res = await adminUsersRequest(`?search=${encodeURIComponent('users-default')}`);
  assert.equal(res.status, 200);
  assert.equal(res.body.users.length, 5);
  assert.deepEqual(res.body.pagination, { page: 1, limit: 20, total: 5, totalPages: 1 });
  assert.deepEqual(
    res.body.users.map((user) => user.id),
    users
      .slice()
      .reverse()
      .map((user) => user._id.toString())
  );
});

test('GET /api/admin/users supports custom page and limit', async () => {
  const users = await createUsers('users-page', 5);

  const res = await adminUsersRequest(
    `?search=${encodeURIComponent('users-page')}&page=2&limit=2`
  );
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.pagination, { page: 2, limit: 2, total: 5, totalPages: 3 });
  assert.deepEqual(
    res.body.users.map((user) => user.id),
    [users[2], users[1]].map((user) => user._id.toString())
  );
});

test('GET /api/admin/users rejects invalid pagination parameters', async () => {
  const invalidQueries = [
    '?limit=101',
    '?page=0',
    '?page=-1',
    '?page=abc',
    '?page=1.5',
    '?limit=0',
    '?limit=abc',
    '?limit=1.5',
    '?page=1&page=2',
  ];

  for (const query of invalidQueries) {
    const res = await adminUsersRequest(query);
    assert.equal(res.status, 400, `${query} must be rejected`);
    assert.equal(res.body.success, false);
  }
});

test('GET /api/admin/users rejects an invalid status or overlong search', async () => {
  assert.equal((await adminUsersRequest('?status=unknown')).status, 400);
  assert.equal((await adminUsersRequest(`?search=${'a'.repeat(121)}`)).status, 400);
  assert.equal((await adminUsersRequest(`?search=${'a'.repeat(120)}`)).status, 200);
});

test('GET /api/admin/users searches member name and email', async () => {
  const user = await createUser('users-search-name', 'user');
  const userId = user._id.toString();

  const byName = await adminUsersRequest(
    `?search=${encodeURIComponent('users-search-name')}`
  );
  assert.ok(byName.body.users.some((entry) => entry.id === userId));

  const byEmail = await adminUsersRequest(
    `?search=${encodeURIComponent(user.email.toUpperCase())}`
  );
  assert.ok(byEmail.body.users.some((entry) => entry.id === userId));
});

test('GET /api/admin/users trims search and escapes regex characters', async () => {
  const target = await createUser('users.regex.target', 'user');
  await createUser('usersXregexYtarget', 'user');

  const trimmed = await adminUsersRequest(
    `?search=${encodeURIComponent('  users.regex.target  ')}`
  );
  assert.equal(trimmed.status, 200);
  assert.deepEqual(
    trimmed.body.users.map((user) => user.id),
    [target._id.toString()]
  );
});

test('GET /api/admin/users filters by every effective membership status', async () => {
  const now = Date.now();
  const token = 'users-statuses';
  const active = await createUser(`${token}-active`, 'user');
  const pending = await createUser(`${token}-pending`, 'user');
  const scheduled = await createUser(`${token}-scheduled`, 'user');
  const storedExpired = await createUser(`${token}-expired`, 'user');
  const stale = await createUser(`${token}-stale`, 'user');
  const none = await createUser(`${token}-none`, 'user');

  await createMembership(active, {
    status: 'Active',
    startDate: new Date(now - DAY),
    endDate: new Date(now + 30 * DAY),
  });
  await createMembership(pending, { status: 'Pending', startDate: null, endDate: null });
  await createMembership(scheduled, {
    status: 'Active',
    startDate: new Date(now + DAY),
    endDate: new Date(now + 30 * DAY),
  });
  await createMembership(storedExpired, {
    status: 'Expired',
    startDate: new Date(now - 60 * DAY),
    endDate: new Date(now - 30 * DAY),
  });
  await createMembership(stale, {
    status: 'Active',
    startDate: new Date(now - 30 * DAY),
    endDate: new Date(now - DAY),
  });

  const scope = `?search=${encodeURIComponent(token)}&limit=100`;
  const getStatus = (status) => adminUsersRequest(`${scope}&status=${status}`);

  const all = await getStatus('all');
  assert.equal(all.status, 200);
  assert.equal(all.body.pagination.total, 6);
  const statusById = new Map(all.body.users.map((user) => [user.id, user.membershipStatus]));
  assert.equal(statusById.get(active._id.toString()), 'active');
  assert.equal(statusById.get(pending._id.toString()), 'pending');
  assert.equal(statusById.get(scheduled._id.toString()), 'scheduled');
  assert.equal(statusById.get(storedExpired._id.toString()), 'expired');
  assert.equal(statusById.get(stale._id.toString()), 'expired');
  assert.equal(statusById.get(none._id.toString()), 'none');

  assert.deepEqual(
    (await getStatus('active')).body.users.map((user) => user.id),
    [active._id.toString()]
  );
  assert.deepEqual(
    (await getStatus('pending')).body.users.map((user) => user.id),
    [pending._id.toString()]
  );
  assert.deepEqual(
    (await getStatus('scheduled')).body.users.map((user) => user.id),
    [scheduled._id.toString()]
  );
  assert.deepEqual(
    (await getStatus('expired')).body.users.map((user) => user.id).sort(),
    [storedExpired._id.toString(), stale._id.toString()].sort()
  );
  assert.deepEqual(
    (await getStatus('none')).body.users.map((user) => user.id),
    [none._id.toString()]
  );
});

test('GET /api/admin/users prioritizes current Active over a scheduled renewal', async () => {
  const now = Date.now();
  const user = await createUser('users-priority', 'user');

  await createMembership(user, {
    status: 'Active',
    startDate: new Date(now - DAY),
    endDate: new Date(now + 30 * DAY),
  });
  await createMembership(user, {
    status: 'Active',
    startDate: new Date(now + 30 * DAY),
    endDate: new Date(now + 60 * DAY),
  });

  const all = await adminUsersRequest(`?search=${encodeURIComponent('users-priority')}`);
  assert.equal(all.body.pagination.total, 1);
  assert.equal(all.body.users[0].membershipStatus, 'active');
  assert.equal(all.body.users[0].hasScheduledRenewal, true);

  const active = await adminUsersRequest(
    `?search=${encodeURIComponent('users-priority')}&status=active`
  );
  assert.equal(active.body.pagination.total, 1);
  assert.equal(active.body.users[0].membershipStatus, 'active');
  assert.equal(active.body.users[0].hasScheduledRenewal, true);

  const scheduled = await adminUsersRequest(
    `?search=${encodeURIComponent('users-priority')}&status=scheduled`
  );
  assert.equal(scheduled.body.pagination.total, 0);
});

test('GET /api/admin/users reports hasScheduledRenewal accurately', async () => {
  const now = Date.now();
  const activeOnly = await createUser('users-renewal-active', 'user');
  const scheduledOnly = await createUser('users-renewal-scheduled', 'user');

  await createMembership(activeOnly, {
    status: 'Active',
    startDate: new Date(now - DAY),
    endDate: new Date(now + DAY),
  });
  await createMembership(scheduledOnly, {
    status: 'Active',
    startDate: new Date(now + DAY),
    endDate: new Date(now + 2 * DAY),
  });

  const res = await adminUsersRequest(`?search=${encodeURIComponent('users-renewal-')}`);
  const byId = new Map(res.body.users.map((user) => [user.id, user]));
  assert.equal(byId.get(activeOnly._id.toString()).hasScheduledRenewal, false);
  assert.equal(byId.get(activeOnly._id.toString()).membershipStatus, 'active');
  assert.equal(byId.get(scheduledOnly._id.toString()).hasScheduledRenewal, true);
  assert.equal(byId.get(scheduledOnly._id.toString()).membershipStatus, 'scheduled');
});

test('GET /api/admin/users returns valid pagination for an empty result set', async () => {
  const res = await adminUsersRequest(
    `?search=${encodeURIComponent('users-no-such-member-xyz')}`
  );
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.users, []);
  assert.deepEqual(res.body.pagination, { page: 1, limit: 20, total: 0, totalPages: 0 });
});

test('GET /api/admin/users sorts newest first with a deterministic _id tie-breaker', async () => {
  const users = await createUsers('users-sort', 3);
  const sameTime = new Date(Date.now() - 1000);
  await Promise.all(
    users.map((user) =>
      User.collection.updateOne({ _id: user._id }, { $set: { createdAt: sameTime } })
    )
  );

  const res = await adminUsersRequest(`?search=${encodeURIComponent('users-sort')}`);
  assert.equal(res.status, 200);
  const expectedIds = users.map((user) => user._id.toString()).sort().reverse();
  assert.deepEqual(res.body.users.map((user) => user.id), expectedIds);
});

test('GET /api/admin/users exposes only the allowed user fields', async () => {
  await createUser('users-shape', 'user');

  const res = await adminUsersRequest(`?search=${encodeURIComponent('users-shape')}`);
  assert.equal(res.status, 200);
  assert.ok(res.body.users.length >= 1);

  for (const user of res.body.users) {
    assert.deepEqual(Object.keys(user).sort(), [
      'createdAt',
      'email',
      'hasScheduledRenewal',
      'id',
      'membershipStatus',
      'name',
      'phone',
    ]);
  }

  const serialized = JSON.stringify(res.body.users);
  assert.equal(serialized.includes('passwordHash'), false);
  assert.equal(serialized.includes('__v'), false);
  assert.equal(serialized.includes('role'), false);
  assert.equal(serialized.includes('token'), false);
});

// --- Admin memberships listing ---

test('GET /api/admin/memberships requires admin access and returns pagination', async () => {
  assert.equal((await adminMembershipsRequest('', null)).status, 401);
  assert.equal((await adminMembershipsRequest('', memberToken)).status, 403);

  const res = await adminMembershipsRequest();
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.ok(Array.isArray(res.body.memberships));
  assert.deepEqual(Object.keys(res.body.pagination).sort(), [
    'limit',
    'page',
    'total',
    'totalPages',
  ]);
  assert.equal(res.body.pagination.page, 1);
  assert.equal(res.body.pagination.limit, 20);
});

test('GET /api/admin/memberships classifies and filters every effective status', async () => {
  const now = Date.now();
  const token = 'memberships-classify';
  const activeUser = await createUser(`${token}-active`, 'user');
  const scheduledUser = await createUser(`${token}-scheduled`, 'user');
  const pendingUser = await createUser(`${token}-pending`, 'user');
  const expiredUser = await createUser(`${token}-expired`, 'user');
  const staleUser = await createUser(`${token}-stale`, 'user');
  const dualUser = await createUser(`${token}-dual`, 'user');

  const current = {
    status: 'Active',
    startDate: new Date(now - DAY),
    endDate: new Date(now + 30 * DAY),
  };
  const future = {
    status: 'Active',
    startDate: new Date(now + 30 * DAY),
    endDate: new Date(now + 60 * DAY),
  };

  const activeRecord = await createMembership(activeUser, current);
  const scheduledRecord = await createMembership(scheduledUser, future);
  const pendingRecord = await createMembership(pendingUser, {
    status: 'Pending',
    startDate: null,
    endDate: null,
  });
  const expiredRecord = await createMembership(expiredUser, {
    status: 'Expired',
    startDate: new Date(now - 60 * DAY),
    endDate: new Date(now - 30 * DAY),
  });
  const staleRecord = await createMembership(staleUser, {
    status: 'Active',
    startDate: new Date(now - 30 * DAY),
    endDate: new Date(now - DAY),
  });
  const dualCurrent = await createMembership(dualUser, current);
  const dualRenewal = await createMembership(dualUser, future);

  const scope = `?search=${encodeURIComponent(token)}&limit=100`;
  const all = await adminMembershipsRequest(`${scope}&status=all`);
  assert.equal(all.status, 200);
  assert.equal(all.body.pagination.total, 7);

  const statusById = new Map(
    all.body.memberships.map((membership) => [membership.id, membership.status])
  );
  assert.equal(statusById.get(activeRecord._id.toString()), 'Active');
  assert.equal(statusById.get(scheduledRecord._id.toString()), 'Scheduled');
  assert.equal(statusById.get(pendingRecord._id.toString()), 'Pending');
  assert.equal(statusById.get(expiredRecord._id.toString()), 'Expired');
  assert.equal(statusById.get(staleRecord._id.toString()), 'Expired');
  assert.equal(statusById.get(dualCurrent._id.toString()), 'Active');
  assert.equal(statusById.get(dualRenewal._id.toString()), 'Scheduled');

  const dualStatuses = all.body.memberships
    .filter((membership) => membership.member && membership.member.id === dualUser._id.toString())
    .map((membership) => membership.status)
    .sort();
  assert.deepEqual(dualStatuses, ['Active', 'Scheduled']);

  const assertFilter = async (status, expectedTotal) => {
    const res = await adminMembershipsRequest(`${scope}&status=${status}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.pagination.total, expectedTotal);
    assert.ok(
      res.body.memberships.every((membership) => membership.status === status),
      `${status} filter must only return matching effective statuses`
    );
  };

  await assertFilter('Active', 2);
  await assertFilter('Scheduled', 2);
  await assertFilter('Pending', 1);
  await assertFilter('Expired', 2);
});

test('GET /api/admin/memberships searches member name and email', async () => {
  const now = Date.now();
  const user = await createUser('memberships-search', 'user');
  const record = await createMembership(user, {
    status: 'Active',
    startDate: new Date(now - DAY),
    endDate: new Date(now + DAY),
  });

  const byName = await adminMembershipsRequest(
    `?search=${encodeURIComponent('memberships-search')}`
  );
  assert.equal(byName.status, 200);
  assert.ok(byName.body.memberships.some((membership) => membership.id === record._id.toString()));

  const byEmail = await adminMembershipsRequest(
    `?search=${encodeURIComponent(user.email.toUpperCase())}`
  );
  const match = byEmail.body.memberships.find(
    (membership) => membership.id === record._id.toString()
  );
  assert.ok(match);
  assert.equal(match.member.name, user.name);
  assert.equal(match.member.email, user.email);
});

test('GET /api/admin/memberships trims search and escapes regex characters', async () => {
  const now = Date.now();
  const target = await createUser('memberships.regex.target', 'user');
  const decoy = await createUser('membershipsXregexYtarget', 'user');
  const window = {
    status: 'Active',
    startDate: new Date(now - DAY),
    endDate: new Date(now + DAY),
  };
  const targetRecord = await createMembership(target, window);
  await createMembership(decoy, window);

  const res = await adminMembershipsRequest(
    `?search=${encodeURIComponent('  memberships.regex.target  ')}`
  );
  assert.equal(res.status, 200);
  assert.deepEqual(
    res.body.memberships.map((membership) => membership.id),
    [targetRecord._id.toString()]
  );
});

test('GET /api/admin/memberships applies default pagination', async () => {
  const now = Date.now();
  const token = 'memberships-default-page';
  const users = await createUsers(token, 5);
  const records = [];

  for (const user of users) {
    records.push(
      await createMembership(user, {
        status: 'Active',
        startDate: new Date(now - DAY),
        endDate: new Date(now + DAY),
      })
    );
  }

  const res = await adminMembershipsRequest(`?search=${encodeURIComponent(token)}`);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.pagination, { page: 1, limit: 20, total: 5, totalPages: 1 });
  assert.deepEqual(
    res.body.memberships.map((membership) => membership.id),
    records.slice().reverse().map((record) => record._id.toString())
  );
});

test('GET /api/admin/memberships supports custom page and limit', async () => {
  const now = Date.now();
  const token = 'memberships-custom-page';
  const users = await createUsers(token, 5);
  const records = [];

  for (const user of users) {
    records.push(
      await createMembership(user, {
        status: 'Active',
        startDate: new Date(now - DAY),
        endDate: new Date(now + DAY),
      })
    );
  }

  const res = await adminMembershipsRequest(
    `?search=${encodeURIComponent(token)}&page=2&limit=2`
  );
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.pagination, { page: 2, limit: 2, total: 5, totalPages: 3 });
  assert.deepEqual(
    res.body.memberships.map((membership) => membership.id),
    [records[2], records[1]].map((record) => record._id.toString())
  );
});

test('GET /api/admin/memberships rejects invalid parameters', async () => {
  const invalidQueries = [
    '?limit=101',
    '?page=0',
    '?page=-1',
    '?page=abc',
    '?page=1.5',
    '?limit=0',
    '?limit=abc',
    '?limit=1.5',
    '?page=1&page=2',
    '?status=active',
    '?status=bogus',
    `?search=${'a'.repeat(121)}`,
  ];

  for (const query of invalidQueries) {
    const res = await adminMembershipsRequest(query);
    assert.equal(res.status, 400, `${query} must be rejected`);
    assert.equal(res.body.success, false);
  }

  assert.equal((await adminMembershipsRequest(`?search=${'a'.repeat(120)}`)).status, 200);
});

test('GET /api/admin/memberships sorts newest first with a deterministic _id tie-breaker', async () => {
  const now = Date.now();
  const token = 'memberships-sort';
  const users = await createUsers(token, 3);
  const records = [];

  for (const user of users) {
    records.push(
      await createMembership(user, {
        status: 'Active',
        startDate: new Date(now - DAY),
        endDate: new Date(now + DAY),
      })
    );
  }

  const sameTime = new Date(Date.now() - 1000);
  await Promise.all(
    records.map((record) =>
      Membership.collection.updateOne({ _id: record._id }, { $set: { createdAt: sameTime } })
    )
  );

  const res = await adminMembershipsRequest(`?search=${encodeURIComponent(token)}`);
  assert.equal(res.status, 200);
  const expectedIds = records.map((record) => record._id.toString()).sort().reverse();
  assert.deepEqual(res.body.memberships.map((membership) => membership.id), expectedIds);
});

test('GET /api/admin/memberships handles missing user and plan references safely', async () => {
  const now = Date.now();
  const window = {
    status: 'Active',
    startDate: new Date(now - DAY),
    endDate: new Date(now + DAY),
  };

  const missingUserRecord = await Membership.create({
    userId: new mongoose.Types.ObjectId(),
    planId: new mongoose.Types.ObjectId(),
    ...window,
  });

  const user = await createUser('memberships-missing-plan', 'user');
  const missingPlanRecord = await createMembership(user, {
    ...window,
    planId: new mongoose.Types.ObjectId(),
  });

  const missingUserRes = await adminMembershipsRequest('?limit=100');
  const missingUser = missingUserRes.body.memberships.find(
    (membership) => membership.id === missingUserRecord._id.toString()
  );
  assert.ok(missingUser);
  assert.equal(missingUser.member, null);
  assert.equal(missingUser.plan, null);

  const missingPlanRes = await adminMembershipsRequest(
    `?search=${encodeURIComponent('memberships-missing-plan')}`
  );
  const missingPlan = missingPlanRes.body.memberships.find(
    (membership) => membership.id === missingPlanRecord._id.toString()
  );
  assert.ok(missingPlan);
  assert.equal(missingPlan.member.id, user._id.toString());
  assert.equal(missingPlan.plan, null);
});

test('GET /api/admin/memberships returns valid pagination for an empty result set', async () => {
  const res = await adminMembershipsRequest(
    `?search=${encodeURIComponent('memberships-no-such-member-xyz')}`
  );
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.memberships, []);
  assert.deepEqual(res.body.pagination, { page: 1, limit: 20, total: 0, totalPages: 0 });
});

test('GET /api/admin/memberships exposes only the allowed fields', async () => {
  const now = Date.now();
  const user = await createUser('memberships-shape', 'user');
  const plan = await createPlan('memberships-shape');
  await createMembership(user, {
    planId: plan._id,
    status: 'Active',
    startDate: new Date(now - DAY),
    endDate: new Date(now + DAY),
  });

  const res = await adminMembershipsRequest(
    `?search=${encodeURIComponent('memberships-shape')}&limit=100`
  );
  assert.equal(res.status, 200);
  assert.ok(res.body.memberships.length >= 1);

  for (const membership of res.body.memberships) {
    assert.deepEqual(Object.keys(membership).sort(), [
      'createdAt',
      'endDate',
      'id',
      'member',
      'plan',
      'startDate',
      'status',
    ]);
    if (membership.member) {
      assert.deepEqual(Object.keys(membership.member).sort(), ['email', 'id', 'name']);
    }
    if (membership.plan) {
      assert.deepEqual(Object.keys(membership.plan).sort(), [
        'durationInMonths',
        'id',
        'name',
      ]);
    }
  }

  const serialized = JSON.stringify(res.body.memberships);
  assert.equal(serialized.includes('passwordHash'), false);
  assert.equal(serialized.includes('razorpay'), false);
  assert.equal(serialized.includes('signature'), false);
  assert.equal(serialized.includes('__v'), false);
  assert.equal(serialized.includes('userId'), false);
  assert.equal(serialized.includes('planId'), false);
});

test('GET /api/admin/memberships does not modify stored membership statuses', async () => {
  const now = Date.now();
  const user = await createUser('memberships-readonly', 'user');
  const stale = await createMembership(user, {
    status: 'Active',
    startDate: new Date(now - 30 * DAY),
    endDate: new Date(now - DAY),
  });

  const res = await adminMembershipsRequest(
    `?search=${encodeURIComponent('memberships-readonly')}`
  );
  assert.equal(res.status, 200);
  const entry = res.body.memberships.find((membership) => membership.id === stale._id.toString());
  assert.ok(entry);
  assert.equal(entry.status, 'Expired');

  const stored = await Membership.findById(stale._id);
  assert.equal(stored.status, 'Active', 'GET must remain read-only');
});

// --- Admin payments listing ---

test('GET /api/admin/payments requires admin access', async () => {
  assert.equal((await adminPaymentsRequest('', null)).status, 401);
  assert.equal((await adminPaymentsRequest('', memberToken)).status, 403);

  const res = await adminPaymentsRequest();
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.ok(Array.isArray(res.body.payments));
  assert.deepEqual(Object.keys(res.body.pagination).sort(), [
    'limit',
    'page',
    'total',
    'totalPages',
  ]);
});

test('GET /api/admin/payments returns all records and filters every allowed status', async () => {
  const token = 'payments-statuses';
  const user = await createUser(token, 'user');
  const statuses = ['Created', 'Pending', 'Captured', 'Failed', 'Refunded'];
  const records = {};

  for (const status of statuses) {
    records[status] = await createPayment(user, { status });
  }

  const idSet = (res) => res.body.payments.map((payment) => payment.id).sort();
  const expectedAll = Object.values(records)
    .map((record) => record._id.toString())
    .sort();

  const all = await adminPaymentsRequest(`?search=${token}&limit=100&status=all`);
  assert.equal(all.status, 200);
  assert.equal(all.body.pagination.total, statuses.length);
  assert.deepEqual(idSet(all), expectedAll);

  for (const status of statuses) {
    const res = await adminPaymentsRequest(`?search=${token}&limit=100&status=${status}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.pagination.total, 1);
    assert.deepEqual(idSet(res), [records[status]._id.toString()]);
    assert.equal(res.body.payments[0].status, status);
  }
});

test('GET /api/admin/payments rejects invalid or repeated status parameters', async () => {
  const queries = [
    '?status=captured',
    '?status=bogus',
    '?status=',
    '?status=Captured&status=Failed',
  ];

  for (const query of queries) {
    const res = await adminPaymentsRequest(query);
    assert.equal(res.status, 400, `${query} must be rejected`);
    assert.equal(res.body.success, false);
  }
});

test('GET /api/admin/payments searches member name, email and payment reference', async () => {
  const token = 'payments-search';
  const user = await createUser(token, 'user');
  const reference = `pay_adminapi_${RUN}_reference_lookup`;
  const payment = await createPayment(user, { razorpayPaymentId: reference });
  const paymentId = payment._id.toString();

  const containsPayment = (res) => {
    assert.equal(res.status, 200);
    return res.body.payments.some((entry) => entry.id === paymentId);
  };

  assert.ok(containsPayment(await adminPaymentsRequest(`?search=${token}`)));
  assert.ok(containsPayment(await adminPaymentsRequest(`?search=${encodeURIComponent(user.email.toUpperCase())}`)));

  const byReference = await adminPaymentsRequest(`?search=${encodeURIComponent(reference)}`);
  assert.equal(byReference.status, 200);
  assert.deepEqual(
    byReference.body.payments.map((entry) => entry.id),
    [paymentId]
  );
  assert.equal(byReference.body.payments[0].reference, reference);
});

test('GET /api/admin/payments trims search and escapes regex characters', async () => {
  const target = await createUser('payments.regex.target', 'user');
  const decoy = await createUser('paymentsXregexYtarget', 'user');
  const targetPayment = await createPayment(target);
  await createPayment(decoy);

  const res = await adminPaymentsRequest(
    `?search=${encodeURIComponent('  payments.regex.target  ')}`
  );
  assert.equal(res.status, 200);
  assert.deepEqual(
    res.body.payments.map((entry) => entry.id),
    [targetPayment._id.toString()]
  );
});

test('GET /api/admin/payments filters with inclusive UTC from/to boundaries', async () => {
  const fromUser = await createUser('payments-from', 'user');
  const toUser = await createUser('payments-to', 'user');
  const rangeUser = await createUser('payments-range', 'user');

  const fromBefore = await createPaymentAt(fromUser, new Date('2020-06-14T23:59:59.999Z'));
  const fromExact = await createPaymentAt(fromUser, new Date('2020-06-15T00:00:00.000Z'));
  const fromAfter = await createPaymentAt(fromUser, new Date('2020-06-20T12:00:00.000Z'));

  const toEarlier = await createPaymentAt(toUser, new Date('2020-06-01T08:00:00.000Z'));
  const toLastMillisecond = await createPaymentAt(toUser, new Date('2020-06-15T23:59:59.999Z'));
  const toNextDay = await createPaymentAt(toUser, new Date('2020-06-16T00:00:00.000Z'));

  const rangeBefore = await createPaymentAt(rangeUser, new Date('2020-06-14T23:59:59.999Z'));
  const rangeStart = await createPaymentAt(rangeUser, new Date('2020-06-15T00:00:00.000Z'));
  const rangeEnd = await createPaymentAt(rangeUser, new Date('2020-06-16T23:59:59.999Z'));
  const rangeAfter = await createPaymentAt(rangeUser, new Date('2020-06-17T00:00:00.000Z'));

  const idsOf = (res) => res.body.payments.map((entry) => entry.id).sort();
  const expected = (...records) => records.map((record) => record._id.toString()).sort();

  const fromOnly = await adminPaymentsRequest('?search=payments-from&from=2020-06-15&limit=100');
  assert.equal(fromOnly.status, 200);
  assert.deepEqual(idsOf(fromOnly), expected(fromExact, fromAfter));
  assert.equal(idsOf(fromOnly).includes(fromBefore._id.toString()), false);

  const toOnly = await adminPaymentsRequest('?search=payments-to&to=2020-06-15&limit=100');
  assert.equal(toOnly.status, 200);
  assert.deepEqual(idsOf(toOnly), expected(toEarlier, toLastMillisecond));
  assert.equal(idsOf(toOnly).includes(toNextDay._id.toString()), false);

  const range = await adminPaymentsRequest(
    '?search=payments-range&from=2020-06-15&to=2020-06-16&limit=100'
  );
  assert.equal(range.status, 200);
  assert.deepEqual(idsOf(range), expected(rangeStart, rangeEnd));
  assert.equal(idsOf(range).includes(rangeBefore._id.toString()), false);
  assert.equal(idsOf(range).includes(rangeAfter._id.toString()), false);
});

test('GET /api/admin/payments rejects invalid dates and reversed ranges', async () => {
  const invalidQueries = [
    '?from=2020-6-15',
    '?from=15-06-2020',
    '?from=2020/06/15',
    '?from=not-a-date',
    '?from=2020-13-01',
    '?from=2020-00-10',
    '?from=2020-06-00',
    '?from=2019-02-29',
    '?to=2020-02-30',
    '?to=2020-06-32',
    '?from=',
    '?to=',
    '?from=2020-06-15&from=2020-06-16',
    '?to=2020-06-15&to=2020-06-16',
    '?from=2020-06-16&to=2020-06-15',
  ];

  for (const query of invalidQueries) {
    const res = await adminPaymentsRequest(query);
    assert.equal(res.status, 400, `${query} must be rejected`);
    assert.equal(res.body.success, false);
  }

  assert.equal((await adminPaymentsRequest('?from=2024-02-29')).status, 200);
  assert.equal((await adminPaymentsRequest('?from=2020-06-15&to=2020-06-15')).status, 200);
});

test('GET /api/admin/payments applies default pagination', async () => {
  const token = 'payments-default-page';
  const user = await createUser(token, 'user');
  const records = [];

  for (let index = 0; index < 5; index += 1) {
    records.push(await createPayment(user));
  }

  const res = await adminPaymentsRequest(`?search=${token}`);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.pagination, { page: 1, limit: 20, total: 5, totalPages: 1 });
  assert.deepEqual(
    res.body.payments.map((entry) => entry.id),
    records
      .slice()
      .reverse()
      .map((record) => record._id.toString())
  );
});

test('GET /api/admin/payments supports custom page and limit', async () => {
  const token = 'payments-custom-page';
  const user = await createUser(token, 'user');
  const records = [];

  for (let index = 0; index < 5; index += 1) {
    records.push(await createPayment(user));
  }

  const res = await adminPaymentsRequest(`?search=${token}&page=2&limit=2`);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.pagination, { page: 2, limit: 2, total: 5, totalPages: 3 });
  assert.deepEqual(
    res.body.payments.map((entry) => entry.id),
    [records[2], records[1]].map((record) => record._id.toString())
  );
});

test('GET /api/admin/payments rejects invalid pagination parameters', async () => {
  const invalidQueries = [
    '?limit=101',
    '?page=0',
    '?page=-1',
    '?page=abc',
    '?page=1.5',
    '?limit=0',
    '?limit=abc',
    '?limit=1.5',
    '?page=1&page=2',
    '?limit=20&limit=30',
    '?search=a&search=b',
    `?search=${'a'.repeat(121)}`,
  ];

  for (const query of invalidQueries) {
    const res = await adminPaymentsRequest(query);
    assert.equal(res.status, 400, `${query} must be rejected`);
    assert.equal(res.body.success, false);
  }

  assert.equal((await adminPaymentsRequest(`?search=${'a'.repeat(120)}`)).status, 200);
});

test('GET /api/admin/payments sorts newest first with a deterministic _id tie-breaker', async () => {
  const token = 'payments-sort';
  const user = await createUser(token, 'user');
  const records = [];

  for (let index = 0; index < 3; index += 1) {
    records.push(await createPayment(user));
  }

  const sameTime = new Date(Date.now() - 1000);
  await Promise.all(
    records.map((record) =>
      Payment.collection.updateOne({ _id: record._id }, { $set: { createdAt: sameTime } })
    )
  );

  const res = await adminPaymentsRequest(`?search=${token}`);
  assert.equal(res.status, 200);
  const expectedIds = records.map((record) => record._id.toString()).sort().reverse();
  assert.deepEqual(res.body.payments.map((entry) => entry.id), expectedIds);
});

test('GET /api/admin/payments handles missing member and plan references', async () => {
  const orphan = await Payment.create({
    userId: new mongoose.Types.ObjectId(),
    membershipId: new mongoose.Types.ObjectId(),
    planId: new mongoose.Types.ObjectId(),
    razorpayOrderId: `order_adminapi_orphan_${RUN}`,
    razorpayPaymentId: `pay_adminapi_orphan_${RUN}`,
    amount: 50000,
    currency: 'INR',
    status: 'Captured',
  });

  const user = await createUser('payments-no-plan', 'user');
  const withoutPlan = await createPayment(user, {
    razorpayPaymentId: `pay_adminapi_noplan_${RUN}`,
  });

  const orphanRes = await adminPaymentsRequest(
    `?search=${encodeURIComponent(orphan.razorpayPaymentId)}`
  );
  assert.equal(orphanRes.status, 200);
  assert.equal(orphanRes.body.payments.length, 1);
  assert.equal(orphanRes.body.payments[0].member, null);
  assert.equal(orphanRes.body.payments[0].plan, null);

  const planlessRes = await adminPaymentsRequest('?search=payments-no-plan&limit=100');
  assert.equal(planlessRes.status, 200);
  const planlessEntry = planlessRes.body.payments.find(
    (entry) => entry.id === withoutPlan._id.toString()
  );
  assert.ok(planlessEntry);
  assert.deepEqual(planlessEntry.member, {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
  });
  assert.equal(planlessEntry.plan, null);
});

test('GET /api/admin/payments keeps paise amounts, preserves fields and hides internals', async () => {
  const user = await createUser('payments-shape', 'user');
  const plan = await createPlan('payments-shape');
  const membership = await createMembership(user, {
    planId: plan._id,
    status: 'Pending',
    startDate: null,
    endDate: null,
  });
  const orderId = `order_adminapi_shape_${RUN}`;
  const payment = await Payment.create({
    userId: user._id,
    membershipId: membership._id,
    planId: plan._id,
    razorpayOrderId: orderId,
    amount: 123456,
    currency: 'INR',
    status: 'Failed',
  });

  const res = await adminPaymentsRequest('?search=payments-shape&limit=100');
  assert.equal(res.status, 200);
  const entry = res.body.payments.find((candidate) => candidate.id === payment._id.toString());
  assert.ok(entry);

  assert.deepEqual(Object.keys(entry).sort(), [
    'amount',
    'createdAt',
    'currency',
    'id',
    'member',
    'membershipId',
    'plan',
    'provider',
    'reference',
    'simulated',
    'status',
  ]);
  assert.equal(entry.amount, 123456, 'amount must stay in paise');
  assert.equal(entry.currency, 'INR');
  assert.equal(entry.status, 'Failed');
  assert.equal(entry.provider, 'RAZORPAY');
  assert.equal(entry.simulated, false);
  assert.equal(entry.reference, null);
  assert.equal(entry.membershipId, membership._id.toString());
  assert.deepEqual(entry.member, {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
  });
  assert.deepEqual(entry.plan, {
    id: plan._id.toString(),
    name: plan.name,
    durationInMonths: plan.durationInMonths,
  });

  const serialized = JSON.stringify(entry);
  assert.equal(serialized.includes('razorpayOrderId'), false);
  assert.equal(serialized.includes(orderId), false);
  assert.equal(serialized.includes('razorpayPaymentId'), false);
  assert.equal(serialized.includes('passwordHash'), false);
  assert.equal(serialized.includes('signature'), false);
  assert.equal(serialized.includes('"userId"'), false);
  assert.equal(serialized.includes('"planId"'), false);
  assert.equal(serialized.includes('__v'), false);
});

test('GET /api/admin/payments labels Demo rows and searches their synthetic reference', async () => {
  const user = await createUser('payments-demo-shape', 'user');
  const plan = await createPlan('payments-demo-shape');
  const demo = await createDemoPayment(user, {
    planId: plan._id,
    amount: 15000,
    status: 'Captured',
  });

  const res = await adminPaymentsRequest(`?search=${encodeURIComponent(demo.demoPaymentId)}`);
  assert.equal(res.status, 200);
  const entry = res.body.payments.find((candidate) => candidate.id === demo._id.toString());
  assert.ok(entry);

  assert.deepEqual(Object.keys(entry).sort(), [
    'amount',
    'createdAt',
    'currency',
    'id',
    'member',
    'membershipId',
    'plan',
    'provider',
    'reference',
    'simulated',
    'status',
  ]);
  assert.equal(entry.provider, 'DEMO');
  assert.equal(entry.simulated, true);
  assert.equal(entry.reference, demo.demoPaymentId);
  assert.equal(entry.amount, 15000);
  assert.equal(entry.currency, 'INR');
  assert.equal(entry.status, 'Captured');

  const serialized = JSON.stringify(entry);
  assert.equal(serialized.includes(demo.demoOrderId), false);
  assert.equal(serialized.includes('demoOrderId'), false);
  assert.equal(serialized.includes('demoPaymentId'), false);
  assert.equal(serialized.includes('razorpayPaymentId'), false);
});

test('GET /api/admin/payments treats legacy rows without provider as non-simulated Razorpay', async () => {
  seq += 1;
  const user = await createUser('payments-legacy-shape', 'user');
  const orderId = `order_adminapi_legacy_${RUN}_${seq}`;
  const paymentId = `pay_adminapi_legacy_${RUN}_${seq}`;
  const inserted = await Payment.collection.insertOne({
    userId: user._id,
    membershipId: new mongoose.Types.ObjectId(),
    planId: new mongoose.Types.ObjectId(),
    razorpayOrderId: orderId,
    razorpayPaymentId: paymentId,
    amount: 4200,
    currency: 'INR',
    status: 'Captured',
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const res = await adminPaymentsRequest(`?search=${encodeURIComponent(paymentId)}`);
  assert.equal(res.status, 200);
  const entry = res.body.payments.find(
    (candidate) => candidate.id === inserted.insertedId.toString()
  );
  assert.ok(entry);
  assert.equal(entry.provider, 'RAZORPAY');
  assert.equal(entry.simulated, false);
  assert.equal(entry.reference, paymentId);
  assert.equal(JSON.stringify(entry).includes(orderId), false);
});

test('GET /api/admin/payments returns valid pagination for an empty result set', async () => {
  const res = await adminPaymentsRequest(
    `?search=${encodeURIComponent('payments-no-such-member-xyz')}`
  );
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.payments, []);
  assert.deepEqual(res.body.pagination, { page: 1, limit: 20, total: 0, totalPages: 0 });
});

test('GET /api/admin/payments does not modify stored payment records', async () => {
  const user = await createUser('payments-readonly', 'user');
  const payment = await createPayment(user, {
    razorpayPaymentId: `pay_adminapi_readonly_${RUN}`,
  });

  const snapshot = (doc) => ({
    status: doc.status,
    amount: doc.amount,
    currency: doc.currency,
    razorpayOrderId: doc.razorpayOrderId,
    razorpayPaymentId: doc.razorpayPaymentId,
    updatedAt: doc.updatedAt,
  });

  const before = snapshot(await Payment.findById(payment._id).lean());
  const res = await adminPaymentsRequest('?search=payments-readonly');
  assert.equal(res.status, 200);
  assert.ok(res.body.payments.some((entry) => entry.id === payment._id.toString()));

  const after = snapshot(await Payment.findById(payment._id).lean());
  assert.deepEqual(after, before, 'GET must remain read-only');
});

// --- Stage 7.3.1 Step 7: Admin Plans Management API ---

const adminPlansRequest = (pathSuffix = '', options = {}, token = adminToken) =>
  request(`/api/admin/plans${pathSuffix}`, {
    ...options,
    headers: { ...authHeader(token), ...(options.headers || {}) },
  });

const validPlanPayload = (label, overrides = {}) => ({
  name: `Admin API Plan ${RUN} ${label}`,
  durationInMonths: 3,
  price: 2499,
  description: 'Quarterly strength and conditioning access',
  benefits: ['Gym floor access', 'Locker room'],
  ...overrides,
});

test('GET /api/admin/plans enforces admin authentication and authorization', async () => {
  const noToken = await request('/api/admin/plans');
  assert.equal(noToken.status, 401);
  assert.equal(noToken.body.success, false);

  const badToken = await request('/api/admin/plans', { headers: authHeader('not.a.token') });
  assert.equal(badToken.status, 401);
  assert.equal(badToken.body.success, false);

  const asMember = await adminPlansRequest('', {}, memberToken);
  assert.equal(asMember.status, 403);
  assert.equal(asMember.body.success, false);
});

test('GET /api/admin/plans returns active and inactive plans, newest first, with allowlisted fields', async () => {
  const older = await createPlan('plans-list-older', {
    isActive: false,
    isRecommended: false,
    benefits: ['Off-peak access'],
  });
  const newer = await createPlan('plans-list-newer', {
    isActive: true,
    isRecommended: true,
    price: 5999,
    durationInMonths: 6,
    benefits: ['All-day access', 'Sauna'],
  });
  // Ensure distinct timestamps so createdAt:-1 order is deterministic.
  await Plan.collection.updateOne(
    { _id: older._id },
    { $set: { createdAt: new Date(Date.now() - 60000) } }
  );

  const res = await adminPlansRequest();
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.ok(Array.isArray(res.body.plans));

  const newerIndex = res.body.plans.findIndex((p) => p.id === newer._id.toString());
  const olderIndex = res.body.plans.findIndex((p) => p.id === older._id.toString());
  assert.ok(newerIndex !== -1, 'active plan should be returned');
  assert.ok(olderIndex !== -1, 'inactive plan should be returned');
  assert.ok(newerIndex < olderIndex, 'newest plan must appear before older plan');

  const serialized = res.body.plans[newerIndex];
  assert.deepEqual(Object.keys(serialized).sort(), [
    'benefits',
    'createdAt',
    'description',
    'durationInMonths',
    'id',
    'isActive',
    'isRecommended',
    'name',
    'price',
    'updatedAt',
  ]);
  assert.equal(serialized.__v, undefined);
  assert.equal(serialized.isActive, true);
  assert.equal(serialized.isRecommended, true);
  assert.equal(serialized.price, 5999);
});

test('GET /api/admin/plans handles an empty collection cleanly', async () => {
  const originalFind = Plan.find;
  Plan.find = () => ({ sort: async () => [] });
  try {
    const res = await adminPlansRequest();
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.deepEqual(res.body.plans, []);
  } finally {
    Plan.find = originalFind;
  }
});

test('POST /api/admin/plans creates a plan with defaults and trims strings', async () => {
  const res = await adminPlansRequest('', {
    method: 'POST',
    body: JSON.stringify({
      name: `  Admin API Plan ${RUN} post-default  `,
      durationInMonths: 1,
      price: 999,
      description: '  Standard monthly membership  ',
      benefits: ['  Cardio zone  ', '  Free weights  '],
    }),
  });

  assert.equal(res.status, 201);
  assert.equal(res.body.success, true);
  assert.equal(res.body.plan.name, `Admin API Plan ${RUN} post-default`);
  assert.equal(res.body.plan.description, 'Standard monthly membership');
  assert.deepEqual(res.body.plan.benefits, ['Cardio zone', 'Free weights']);
  assert.equal(res.body.plan.isRecommended, false);
  assert.equal(res.body.plan.isActive, true);
  assert.equal(res.body.plan.price, 999);

  const saved = await Plan.findById(res.body.plan.id).lean();
  assert.ok(saved);
  assert.equal(saved.isRecommended, false);
  assert.equal(saved.isActive, true);
});

test('POST /api/admin/plans accepts optional flags and zero price', async () => {
  const res = await adminPlansRequest('', {
    method: 'POST',
    body: JSON.stringify(
      validPlanPayload('post-optional', {
        price: 0,
        durationInMonths: 120,
        isRecommended: true,
        isActive: false,
        benefits: [],
      })
    ),
  });

  assert.equal(res.status, 201);
  assert.equal(res.body.plan.price, 0);
  assert.equal(res.body.plan.durationInMonths, 120);
  assert.equal(res.body.plan.isRecommended, true);
  assert.equal(res.body.plan.isActive, false);
  assert.deepEqual(res.body.plan.benefits, []);
});

test('POST /api/admin/plans rejects invalid payloads, unknown fields and malformed bodies', async () => {
  const invalidPayloads = [
    [],
    validPlanPayload('bad-name-short', { name: 'A' }),
    validPlanPayload('bad-name-ws', { name: '   ' }),
    validPlanPayload('bad-name-long', { name: `Admin API Plan ${RUN} ${'x'.repeat(80)}` }),
    validPlanPayload('bad-name-type', { name: 12345 }),
    validPlanPayload('bad-duration-zero', { durationInMonths: 0 }),
    validPlanPayload('bad-duration-over', { durationInMonths: 121 }),
    validPlanPayload('bad-duration-float', { durationInMonths: 1.5 }),
    validPlanPayload('bad-duration-type', { durationInMonths: '6' }),
    validPlanPayload('bad-price-neg', { price: -1 }),
    validPlanPayload('bad-price-type', { price: '999' }),
    validPlanPayload('bad-desc-empty', { description: '   ' }),
    validPlanPayload('bad-desc-long', { description: 'd'.repeat(501) }),
    validPlanPayload('bad-desc-type', { description: 99 }),
    validPlanPayload('bad-benefits-type', { benefits: 'Gym access' }),
    validPlanPayload('bad-benefits-count', {
      benefits: Array.from({ length: 21 }, (_, idx) => `Benefit ${idx}`),
    }),
    validPlanPayload('bad-benefits-item-type', { benefits: ['Valid', 42] }),
    validPlanPayload('bad-benefits-item-empty', { benefits: ['Valid', '   '] }),
    validPlanPayload('bad-rec-type', { isRecommended: 'yes' }),
    validPlanPayload('bad-active-type', { isActive: 'true' }),
    { ...validPlanPayload('unknown-field'), extraField: 'nope' },
  ];

  for (const payload of invalidPayloads) {
    const res = await adminPlansRequest('', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    assert.equal(res.status, 400, `Expected 400 for payload: ${JSON.stringify(payload)}`);
    assert.equal(res.body.success, false);
  }
});

test('POST /api/admin/plans rejects duplicate names with 409 and handles concurrent races', async () => {
  const first = await adminPlansRequest('', {
    method: 'POST',
    body: JSON.stringify(validPlanPayload('post-dup')),
  });
  assert.equal(first.status, 201);

  const duplicate = await adminPlansRequest('', {
    method: 'POST',
    body: JSON.stringify(validPlanPayload('post-dup')),
  });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.success, false);

  const racePayload = JSON.stringify(validPlanPayload('post-race'));
  const [r1, r2] = await Promise.all([
    adminPlansRequest('', { method: 'POST', body: racePayload }),
    adminPlansRequest('', { method: 'POST', body: racePayload }),
  ]);
  const statuses = [r1.status, r2.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [201, 409]);
});

test('PUT /api/admin/plans/:id supports full and partial updates without touching memberships or payments', async () => {
  const plan = await createPlan('put-target', {
    durationInMonths: 3,
    price: 2500,
    description: 'Initial description',
    benefits: ['Gym floor'],
    isRecommended: false,
    isActive: true,
  });
  const memberUser = await createUser('put-member', 'user');
  const membership = await createMembership(memberUser, {
    planId: plan._id,
    status: 'Active',
    startDate: new Date(Date.now() - 5 * DAY),
    endDate: new Date(Date.now() + 25 * DAY),
  });
  const payment = await createPayment(memberUser, {
    planId: plan._id,
    membershipId: membership._id,
    amount: 250000,
    status: 'Captured',
  });

  // Partial update preserves omitted fields.
  const partialRes = await adminPlansRequest(`/${plan._id}`, {
    method: 'PUT',
    body: JSON.stringify({ price: 2999, isRecommended: true }),
  });
  assert.equal(partialRes.status, 200);
  assert.equal(partialRes.body.plan.price, 2999);
  assert.equal(partialRes.body.plan.isRecommended, true);
  assert.equal(partialRes.body.plan.name, plan.name);
  assert.equal(partialRes.body.plan.durationInMonths, 3);
  assert.equal(partialRes.body.plan.description, 'Initial description');
  assert.deepEqual(partialRes.body.plan.benefits, ['Gym floor']);
  assert.equal(partialRes.body.plan.isActive, true);

  // Full update.
  const fullRes = await adminPlansRequest(`/${plan._id}`, {
    method: 'PUT',
    body: JSON.stringify({
      name: `  Admin API Plan ${RUN} put-updated  `,
      durationInMonths: 6,
      price: 4999,
      description: '  Updated description  ',
      benefits: ['  All access  '],
      isRecommended: false,
      isActive: false,
    }),
  });
  assert.equal(fullRes.status, 200);
  assert.equal(fullRes.body.plan.name, `Admin API Plan ${RUN} put-updated`);
  assert.equal(fullRes.body.plan.durationInMonths, 6);
  assert.equal(fullRes.body.plan.price, 4999);
  assert.equal(fullRes.body.plan.description, 'Updated description');
  assert.deepEqual(fullRes.body.plan.benefits, ['All access']);
  assert.equal(fullRes.body.plan.isRecommended, false);
  assert.equal(fullRes.body.plan.isActive, false);

  const membershipAfter = await Membership.findById(membership._id).lean();
  const paymentAfter = await Payment.findById(payment._id).lean();
  assert.equal(membershipAfter.status, 'Active');
  assert.equal(membershipAfter.planId.toString(), plan._id.toString());
  assert.equal(paymentAfter.amount, 250000);
  assert.equal(paymentAfter.status, 'Captured');
});

test('PUT /api/admin/plans/:id validates ObjectId, existence, fields, unknown keys and duplicate names', async () => {
  const existing = await createPlan('put-existing');
  const other = await createPlan('put-other');

  const badId = await adminPlansRequest('/not-an-object-id', {
    method: 'PUT',
    body: JSON.stringify({ price: 1200 }),
  });
  assert.equal(badId.status, 400);

  const missingId = await adminPlansRequest(`/${new mongoose.Types.ObjectId()}`, {
    method: 'PUT',
    body: JSON.stringify({ price: 1200 }),
  });
  assert.equal(missingId.status, 404);

  const invalidField = await adminPlansRequest(`/${existing._id}`, {
    method: 'PUT',
    body: JSON.stringify({ price: -10 }),
  });
  assert.equal(invalidField.status, 400);

  const unknownField = await adminPlansRequest(`/${existing._id}`, {
    method: 'PUT',
    body: JSON.stringify({ price: 1200, unknownKey: true }),
  });
  assert.equal(unknownField.status, 400);

  const duplicateName = await adminPlansRequest(`/${existing._id}`, {
    method: 'PUT',
    body: JSON.stringify({ name: other.name }),
  });
  assert.equal(duplicateName.status, 409);
});

test('PATCH /api/admin/plans/:id/status toggles active status, updates public visibility, and preserves memberships and payments', async () => {
  const plan = await createPlan('patch-target', { isActive: true, price: 1999 });
  const memberUser = await createUser('patch-member', 'user');
  const membership = await createMembership(memberUser, {
    planId: plan._id,
    status: 'Active',
    startDate: new Date(Date.now() - 2 * DAY),
    endDate: new Date(Date.now() + 28 * DAY),
  });
  const payment = await createPayment(memberUser, {
    planId: plan._id,
    membershipId: membership._id,
    amount: 199900,
    status: 'Captured',
  });

  // Deactivate.
  const deactivateRes = await adminPlansRequest(`/${plan._id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ isActive: false }),
  });
  assert.equal(deactivateRes.status, 200);
  assert.equal(deactivateRes.body.success, true);
  assert.equal(deactivateRes.body.plan.isActive, false);

  const publicListAfterDeactivate = await request('/api/plans');
  assert.equal(publicListAfterDeactivate.status, 200);
  assert.equal(
    publicListAfterDeactivate.body.plans.some((p) => p.id === plan._id.toString()),
    false
  );
  const publicSingleAfterDeactivate = await request(`/api/plans/${plan._id}`);
  assert.equal(publicSingleAfterDeactivate.status, 404);

  // Reactivate.
  const reactivateRes = await adminPlansRequest(`/${plan._id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ isActive: true }),
  });
  assert.equal(reactivateRes.status, 200);
  assert.equal(reactivateRes.body.plan.isActive, true);

  const publicListAfterReactivate = await request('/api/plans');
  assert.equal(publicListAfterReactivate.status, 200);
  assert.equal(
    publicListAfterReactivate.body.plans.some((p) => p.id === plan._id.toString()),
    true
  );
  const publicSingleAfterReactivate = await request(`/api/plans/${plan._id}`);
  assert.equal(publicSingleAfterReactivate.status, 200);

  // Existing membership and payment untouched.
  const membershipAfter = await Membership.findById(membership._id).lean();
  const paymentAfter = await Payment.findById(payment._id).lean();
  assert.equal(membershipAfter.status, 'Active');
  assert.equal(paymentAfter.amount, 199900);
  assert.equal(paymentAfter.status, 'Captured');
});

test('PATCH /api/admin/plans/:id/status rejects invalid payloads, unknown fields, invalid ObjectIds and missing plans', async () => {
  const plan = await createPlan('patch-validation');

  const badId = await adminPlansRequest('/not-an-object-id/status', {
    method: 'PATCH',
    body: JSON.stringify({ isActive: false }),
  });
  assert.equal(badId.status, 400);

  const missingPlan = await adminPlansRequest(`/${new mongoose.Types.ObjectId()}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ isActive: false }),
  });
  assert.equal(missingPlan.status, 404);

  const invalidBodies = [
    {},
    [],
    { isActive: 'false' },
    { isActive: 1 },
    { isActive: null },
    { isActive: false, name: 'extra' },
  ];
  for (const body of invalidBodies) {
    const res = await adminPlansRequest(`/${plan._id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
    assert.equal(res.status, 400, `Expected 400 for PATCH body: ${JSON.stringify(body)}`);
    assert.equal(res.body.success, false);
  }
});
