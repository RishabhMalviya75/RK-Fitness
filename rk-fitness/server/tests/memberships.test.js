// Membership purchase, queueing and isolation tests. Test database only.
//
// The Phase 5 purchase route is now an alias of the payment-order flow: it must always
// create a payable order + Payment row, never a Pending membership that cannot be paid.
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const app = require('../server');
const Plan = require('../models/Plan');
const Membership = require('../models/Membership');
const Payment = require('../models/Payment');
const User = require('../models/User');
const razorpay = require('../config/razorpay');
const { remainingDays } = require('../utils/membershipDates');
const {
  connectTestDb,
  disconnectTestDb,
  startServer,
  stopServer,
} = require('./helpers');

const TEST_PLAN_PREFIX = 'Membership Test Plan ';
const TEST_EMAIL_RE = /^test\.membership\./;

let server;
let baseUrl;
let plan;
let inactivePlan;

const sessions = new Map();

// A previous run may have left this suite's database without the expected user,
// so make sure the user exists before a test references it.
const ensureUser = async (email) => {
  const existing = await User.findOne({ email });
  if (existing) return existing;
  return User.create({ name: 'Membership Tester', email, phone: '+919999999999', passwordHash: 'test-only-no-login' });
};

// The bearer value is only a key into sessions; the real token is minted (and
// the user re-created if a previous run deleted it) at request time.
const signToken = (userId) =>
  jwt.sign({ id: userId.toString(), role: 'user' }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '1h',
  });

const request = async (path, options = {}) => {
  let opts = options;
  const header = options.headers && options.headers.Authorization;
  const userId = header && sessions.get(header.slice(7));
  if (userId) {
    const user = await User.findById(userId);
    if (!user) {
      await User.create({ _id: userId, name: 'Membership Tester', email: `orphan+${userId}@example.test`, phone: '+919999999999', passwordHash: 'test-only-no-login' });
    }
    opts = { ...options, headers: { ...options.headers, Authorization: `Bearer ${signToken(userId)}` } };
  }
  const response = await fetch(`${baseUrl}${path}`, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};

const register = async (email) => {
  const user = await ensureUser(email);
  const token = `session-${user._id}`;
  sessions.set(token, user._id.toString());
  return { token };
};

const purchase = (token, planId) =>
  request('/api/memberships/purchase', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ planId }),
  });

// Razorpay is stubbed: the purchase route must still open a real order, not just record a row.
let orderSeq = 0;
const stubClient = ({ reject = null } = {}) => ({
  orders: {
    create: async (args) => {
      if (reject) throw reject;
      orderSeq += 1;
      return { id: `order_membership_${orderSeq}`, amount: args.amount, currency: args.currency };
    },
  },
});

test.before(async () => {
  await connectTestDb();
  process.env.PAYMENT_PROVIDER = 'razorpay';
  process.env.RAZORPAY_KEY_ID = 'rzp_test_membershipsuite';
  process.env.RAZORPAY_KEY_SECRET = 'memberships-test-key-secret-not-real';
  razorpay.setClient(stubClient());

  // Clear any membership, payment or plan rows left behind by a previous run.
  await Payment.deleteMany({});
  await Membership.deleteMany({});
  await Plan.deleteMany({ name: { $regex: `^${TEST_PLAN_PREFIX}` } });

  plan = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Active`,
    durationInMonths: 1,
    price: 999,
    description: 'Active plan',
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
  const ids = users.map((u) => u._id);
  await Payment.deleteMany({ userId: { $in: ids } });
  await Membership.deleteMany({ userId: { $in: ids } });
  await User.deleteMany({ email: TEST_EMAIL_RE });
  // Users vanished with their memberships may leave orphan rows.
  await Payment.deleteMany({ 'membershipId': { $in: (await Membership.find({ planId: { $in: [plan._id, inactivePlan._id] } }).select('_id')).map((m) => m._id) } });
  await Membership.deleteMany({ 'planId': { $in: [plan._id, inactivePlan._id] } });
  await Plan.deleteMany({ name: { $regex: `^${TEST_PLAN_PREFIX}` } });
  await stopServer(server);
  await disconnectTestDb();
});

test.beforeEach(() => {
  process.env.PAYMENT_PROVIDER = 'razorpay';
  process.env.RAZORPAY_KEY_ID = 'rzp_test_membershipsuite';
  process.env.RAZORPAY_KEY_SECRET = 'memberships-test-key-secret-not-real';
  razorpay.setClient(stubClient());
});

test('unauthenticated purchase is rejected with 401', async () => {
  const { status } = await request('/api/memberships/purchase', {
    method: 'POST',
    body: JSON.stringify({ planId: plan._id.toString() }),
  });
  assert.equal(status, 401);
});

test('purchase rejects a malformed plan id with 400 and writes nothing', async (t) => {
  const { token } = await register(`test.membership.${t.name.replace(/[^a-z0-9]+/gi, '-')}@example.test`);
  const { status } = await purchase(token, 'not-an-id');
  assert.equal(status, 400);
  const userId = sessions.get(token);
  assert.equal(await Membership.countDocuments({ userId }), 0);
});

test('purchase rejects an inactive plan with 404', async (t) => {
  const { token } = await register(`test.membership.${t.name.replace(/[^a-z0-9]+/gi, '-')}@example.test`);
  const { status, body } = await purchase(token, inactivePlan._id.toString());
  assert.equal(status, 404, `unexpected ${status}: ${JSON.stringify(body)}`);
  assert.equal(body.success, false);
});

test('the legacy purchase route creates a payable Pending membership, Payment and order', async (t) => {
  const { token } = await register(`test.membership.${t.name.replace(/[^a-z0-9]+/gi, '-')}@example.test`);
  const { status, body } = await purchase(token, plan._id.toString());

  assert.equal(status, 201);
  assert.equal(body.membership.status, 'Pending');
  assert.equal(body.membership.startDate, null, 'never activates before payment');
  assert.equal(body.membership.endDate, null);
  assert.equal(body.membership.remainingDays, 0);
  assert.equal(body.membership.plan.price, 999);
  assert.ok(body.order.id, 'the route must return a payable order');
  assert.equal(body.order.amount, 99900);
  assert.equal(body.order.currency, 'INR');
  assert.equal(body.order.membershipId, body.membership.id);

  const payment = await Payment.findOne({ membershipId: body.membership.id });
  assert.ok(payment, 'a Payment row exists for every pending purchase');
  assert.equal(payment.status, 'Created');
  assert.equal(payment.razorpayOrderId, body.order.id);
});

test('a gateway failure leaves no unusable Pending membership and allows a clean retry', async (t) => {
  razorpay.setClient(stubClient({ reject: new Error('gateway down') }));
  const { token } = await register(`test.membership.${t.name.replace(/[^a-z0-9]+/gi, '-')}@example.test`);
  const userId = sessions.get(token);

  const first = await purchase(token, plan._id.toString());
  assert.equal(first.status, 502);
  assert.equal(await Membership.countDocuments({ userId }), 0);
  assert.equal(await Payment.countDocuments({ userId }), 0);

  razorpay.setClient(stubClient());
  const retry = await purchase(token, plan._id.toString());
  assert.equal(retry.status, 201);
  assert.equal(await Membership.countDocuments({ userId, status: 'Pending' }), 1);
});

test('a second purchase is rejected with 409 while one is pending', async (t) => {
  const { token } = await register(`test.membership.${t.name.replace(/[^a-z0-9]+/gi, '-')}@example.test`);

  const first = await purchase(token, plan._id.toString());
  assert.equal(first.status, 201, 'the first purchase must be queued');

  const userId = sessions.get(token);
  const pendingForUser = () => Membership.countDocuments({ userId, status: 'Pending' });
  assert.equal(await pendingForUser(), 1);

  const { status, body } = await purchase(token, plan._id.toString());
  assert.equal(status, 409);
  assert.match(body.message, /pending purchase/i);

  assert.equal(await pendingForUser(), 1, 'no duplicate Pending row was created');
});

test('a client-supplied price, status or date is ignored', async (t) => {
  const { token } = await register(`test.membership.${t.name.replace(/[^a-z0-9]+/gi, '-')}@example.test`);
  const { status, body } = await request('/api/memberships/purchase', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      planId: plan._id.toString(),
      price: 1,
      amount: 1,
      status: 'Active',
      startDate: '2020-01-01T00:00:00.000Z',
    }),
  });

  assert.equal(status, 201);
  assert.equal(body.membership.plan.price, 999, 'tampered price ignored');
  assert.equal(body.membership.status, 'Pending', 'tampered status ignored');
  assert.equal(body.membership.startDate, null, 'tampered startDate ignored');
});

test('my-membership returns the pending purchase for its owner only', async (t) => {
  const { token } = await register(`test.membership.${t.name.replace(/[^a-z0-9]+/gi, '-')}@example.test`);
  await purchase(token, plan._id.toString());
  const { status, body } = await request('/api/memberships/my-membership', {
    headers: { Authorization: `Bearer ${token}` },
  });

  assert.equal(status, 200);
  assert.equal(body.membership.status, 'Pending');
  assert.equal(body.membership.plan.name, `${TEST_PLAN_PREFIX}Active`);
});

const DAY_MS = 24 * 60 * 60 * 1000;
const seedActive = (userId, startOffsetDays, endOffsetDays) =>
  Membership.create({
    userId,
    planId: plan._id,
    status: 'Active',
    startDate: new Date(Date.now() + startOffsetDays * DAY_MS),
    endDate: new Date(Date.now() + endOffsetDays * DAY_MS),
  });

test('my-membership separates the current term from a scheduled renewal', async (t) => {
  const { token } = await register(`test.membership.${t.name.replace(/[^a-z0-9]+/gi, '-')}@example.test`);
  const userId = sessions.get(token);
  const current = await seedActive(userId, -10, 20);
  const scheduled = await seedActive(userId, 20, 50);

  const { status, body } = await request('/api/memberships/my-membership', {
    headers: { Authorization: `Bearer ${token}` },
  });

  assert.equal(status, 200);
  assert.equal(body.current.id, current._id.toString(), 'today’s term is the current one');
  assert.equal(body.current.state, 'current');
  assert.equal(body.membership.id, current._id.toString(), 'legacy primary stays current');
  assert.equal(body.scheduled.length, 1);
  assert.equal(body.scheduled[0].id, scheduled._id.toString());
  assert.equal(body.scheduled[0].state, 'scheduled', 'a future term is never labelled current');
  assert.equal(body.pending, null);
  assert.equal(body.expired, null);

  const expectedDays =
    remainingDays(current.endDate) + remainingDays(scheduled.endDate, scheduled.startDate);
  assert.equal(body.totalRemainingDays, expectedDays, 'remaining days include the queued term');
});

test('a scheduled-only membership is never returned as the current membership', async (t) => {
  const { token } = await register(`test.membership.${t.name.replace(/[^a-z0-9]+/gi, '-')}@example.test`);
  const userId = sessions.get(token);
  const scheduled = await seedActive(userId, 5, 35);

  const { status, body } = await request('/api/memberships/my-membership', {
    headers: { Authorization: `Bearer ${token}` },
  });

  assert.equal(status, 200);
  assert.equal(body.current, null, 'nothing covers now, so nothing is current');
  assert.equal(body.membership, null, 'the primary record must not fabricate a current term');
  assert.equal(body.scheduled.length, 1);
  assert.equal(body.scheduled[0].id, scheduled._id.toString());
  assert.equal(body.totalRemainingDays, remainingDays(scheduled.endDate, scheduled.startDate));
});

test('an expired term is reported as expired while a closed checkout is not a membership', async (t) => {
  const { token } = await register(`test.membership.${t.name.replace(/[^a-z0-9]+/gi, '-')}@example.test`);
  const userId = sessions.get(token);
  const genuine = await seedActive(userId, -40, -10);
  // Pair 1 closes a checkout with an update, which intentionally bypasses model validation:
  // an Expired row with null dates is a closed checkout, not a dated membership term.
  const closed = await Membership.create({
    userId,
    planId: plan._id,
    status: 'Pending',
    startDate: null,
    endDate: null,
  });
  await Membership.updateOne({ _id: closed._id }, { $set: { status: 'Expired' } });

  const { status, body } = await request('/api/memberships/my-membership', {
    headers: { Authorization: `Bearer ${token}` },
  });

  assert.equal(status, 200);
  assert.equal(body.current, null);
  assert.equal(body.scheduled.length, 0);
  assert.equal(body.pending, null);
  assert.equal(body.expired.id, genuine._id.toString(), 'only a dated term is expired membership');
  assert.equal(body.expired.state, 'expired');
  assert.equal(body.expired.remainingDays, 0);
  assert.equal(body.membership.id, genuine._id.toString(), 'legacy primary falls back to expired');
  assert.notEqual(body.expired.id, closed._id.toString());
  assert.equal((await Membership.findById(genuine._id)).status, 'Expired', 'lazy expiry persisted');

  const history = await request('/api/memberships/history', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const states = new Map(history.body.memberships.map((m) => [m.id, m.state]));
  assert.equal(states.get(genuine._id.toString()), 'expired');
  assert.equal(states.get(closed._id.toString()), 'closed', 'closed checkouts stay distinguishable');
});

test('my-membership can expose a pending renewal alongside the current term', async (t) => {
  const { token } = await register(`test.membership.${t.name.replace(/[^a-z0-9]+/gi, '-')}@example.test`);
  const userId = sessions.get(token);
  const current = await seedActive(userId, -5, 25);
  const pending = await Membership.create({
    userId,
    planId: plan._id,
    status: 'Pending',
    startDate: null,
    endDate: null,
  });

  const { status, body } = await request('/api/memberships/my-membership', {
    headers: { Authorization: `Bearer ${token}` },
  });

  assert.equal(status, 200);
  assert.equal(body.current.id, current._id.toString());
  assert.equal(body.membership.id, current._id.toString(), 'paid current term remains primary');
  assert.equal(body.pending.id, pending._id.toString());
  assert.equal(body.pending.state, 'pending');
  assert.equal(body.scheduled.length, 0);
});

test('totalRemainingDays counts an overlapping current and scheduled term once', async (t) => {
  const { token } = await register(`test.membership.${t.name.replace(/[^a-z0-9]+/gi, '-')}@example.test`);
  const userId = sessions.get(token);
  const current = await seedActive(userId, -10, 20);
  const scheduled = await seedActive(userId, 10, 40);

  const { status, body } = await request('/api/memberships/my-membership', {
    headers: { Authorization: `Bearer ${token}` },
  });

  assert.equal(status, 200);
  assert.equal(body.current.id, current._id.toString());
  assert.equal(body.scheduled.length, 1);
  assert.equal(body.scheduled[0].id, scheduled._id.toString());
  // The old sum was 20 remaining + 30 queued = 50. The union runs from now to endDate = 40.
  assert.equal(body.totalRemainingDays, remainingDays(scheduled.endDate));
  assert.equal(body.hasOverlappingMemberships, true);
  assert.deepEqual(
    body.overlapping.map((membership) => membership.id).sort(),
    [current._id.toString(), scheduled._id.toString()].sort(),
    'both overlapping terms are reported, not hidden'
  );
  assert.equal(body.overlapping.find((m) => m.id === scheduled._id.toString()).state, 'scheduled');
});

test('overlapping scheduled renewals are counted once and exposed', async (t) => {
  const { token } = await register(`test.membership.${t.name.replace(/[^a-z0-9]+/gi, '-')}@example.test`);
  const userId = sessions.get(token);
  const first = await seedActive(userId, 10, 40);
  const second = await seedActive(userId, 30, 60);

  const { status, body } = await request('/api/memberships/my-membership', {
    headers: { Authorization: `Bearer ${token}` },
  });

  assert.equal(status, 200);
  assert.equal(body.current, null, 'neither future term covers today');
  assert.equal(body.membership, null);
  assert.equal(body.scheduled.length, 2);
  // Union runs from the first start (+10) to the last end (+60): 50 days, not 30 + 30.
  assert.equal(body.totalRemainingDays, remainingDays(second.endDate, first.startDate));
  assert.equal(body.hasOverlappingMemberships, true);
  assert.deepEqual(
    body.overlapping.map((membership) => membership.id).sort(),
    [first._id.toString(), second._id.toString()].sort()
  );
});

test('overlapping current terms cannot be concealed by the current selection', async (t) => {
  const { token } = await register(`test.membership.${t.name.replace(/[^a-z0-9]+/gi, '-')}@example.test`);
  const userId = sessions.get(token);
  // The earlier term extends further. Selecting only the latest start would hide its extra days.
  const earlier = await seedActive(userId, -20, 50);
  const later = await seedActive(userId, -10, 30);

  const { status, body } = await request('/api/memberships/my-membership', {
    headers: { Authorization: `Bearer ${token}` },
  });

  assert.equal(status, 200);
  assert.equal(body.current.id, earlier._id.toString(), 'earliest start is deterministic');
  assert.equal(body.membership.id, earlier._id.toString());
  assert.equal(body.scheduled.length, 0);
  assert.equal(body.totalRemainingDays, remainingDays(earlier.endDate));
  assert.equal(body.hasOverlappingMemberships, true);
  assert.deepEqual(
    body.overlapping.map((membership) => membership.id).sort(),
    [earlier._id.toString(), later._id.toString()].sort(),
    'the later overlapping current term remains visible'
  );
  assert.equal(body.overlapping.filter((m) => m.state === 'current').length, 2);
});

test('adjacent early renewals keep their exact combined days and are not flagged', async (t) => {
  const { token } = await register(`test.membership.${t.name.replace(/[^a-z0-9]+/gi, '-')}@example.test`);
  const userId = sessions.get(token);
  const current = await seedActive(userId, -5, 25);
  const scheduled = await seedActive(userId, 25, 55);

  const { status, body } = await request('/api/memberships/my-membership', {
    headers: { Authorization: `Bearer ${token}` },
  });

  assert.equal(status, 200);
  assert.equal(body.current.state, 'current');
  assert.equal(body.scheduled.length, 1);
  assert.equal(body.scheduled[0].state, 'scheduled');
  assert.equal(
    body.totalRemainingDays,
    remainingDays(current.endDate) + remainingDays(scheduled.endDate, scheduled.startDate),
    'normal queueing behavior is unchanged'
  );
  assert.equal(body.hasOverlappingMemberships, false);
  assert.deepEqual(body.overlapping, []);
});

test('users cannot see another users membership records', async (t) => {
  const owner = await register(`test.membership.${t.name.replace(/[^a-z0-9]+/gi, '-')}-owner@example.test`);
  const stranger = await register(`test.membership.${t.name.replace(/[^a-z0-9]+/gi, '-')}-stranger@example.test`);
  await purchase(owner.token, plan._id.toString());
  await purchase(stranger.token, plan._id.toString());

  const { status: strangerStatus, body: strangerBody } = await request('/api/memberships/history', {
    headers: { Authorization: `Bearer ${stranger.token}` },
  });
  const { status: ownerStatus, body: ownerBody } = await request('/api/memberships/history', {
    headers: { Authorization: `Bearer ${owner.token}` },
  });
  assert.equal(strangerStatus, 200, `stranger history: ${JSON.stringify(strangerBody)}`);
  assert.equal(ownerStatus, 200, `owner history: ${JSON.stringify(ownerBody)}`);

  const strangerIds = strangerBody.memberships.map((m) => m.id);
  const ownerIds = ownerBody.memberships.map((m) => m.id);
  assert.equal(strangerIds.length, 1, 'stranger only sees their own record');
  assert.equal(ownerIds.length, 1);
  assert.notEqual(strangerIds[0], ownerIds[0], 'records are isolated per user');
});

test('history requires authentication', async () => {
  const { status } = await request('/api/memberships/history');
  assert.equal(status, 401);
});
