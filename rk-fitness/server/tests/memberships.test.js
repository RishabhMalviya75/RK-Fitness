// Membership purchase, queueing and isolation tests. Test database only.
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const app = require('../server');
const Plan = require('../models/Plan');
const Membership = require('../models/Membership');
const User = require('../models/User');
const {
  connectTestDb,
  disconnectTestDb,
  startServer,
  stopServer,
} = require('./helpers');

const TEST_PLAN_PREFIX = 'Membership Test Plan ';
const TEST_EMAIL_RE = /^test\.membership\./;
const PASSWORD = 'StrongPass123';

// Each test registers its own user so a duplicate-email 409 can never leak a
// missing token into the request under test.
const uniqueEmail = (label) =>
  `test.membership.only.${String(label).toLowerCase().replace(/[^a-z0-9]+/g, '-')}@example.test`;

let server;
let baseUrl;
let plan;
let inactivePlan;

const sessions = new Map();

// Other files in this suite wipe every test.* user (cleanupUsers) at arbitrary
// times, so a user registered earlier may be gone by the time a test runs.
const ensureUser = async (email) => {
  const existing = await User.findOne({ email });
  if (existing) return existing;
  return User.create({ name: 'Membership Tester', email, phone: '+919999999999', passwordHash: 'test-only-no-login' });
};

// The bearer value is only a key into sessions; the real token is minted (and
// the user re-created if a concurrent file deleted it) at request time.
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

test.before(async () => {
  await connectTestDb();
  // Other files in the suite call cleanupUsers(), which deletes every test.* user
  // at arbitrary times; clear any rows those users left behind.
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
  const users = await User.find({ email: TEST_EMAIL_RE }).select('_id');
  await Membership.deleteMany({ userId: { $in: users.map((u) => u._id) } });
  await User.deleteMany({ email: TEST_EMAIL_RE });
  // Users vanished with their memberships may leave orphan rows.
  await Membership.deleteMany({ 'planId': { $in: [plan._id, inactivePlan._id] } });
  await Plan.deleteMany({ name: { $regex: `^${TEST_PLAN_PREFIX}` } });
  await stopServer(server);
  await disconnectTestDb();
});

test('unauthenticated purchase is rejected with 401', async () => {
  const { status } = await request('/api/memberships/purchase', {
    method: 'POST',
    body: JSON.stringify({ planId: plan._id.toString() }),
  });
  assert.equal(status, 401);
});

test('purchase rejects a malformed plan id with 400', async (t) => {
  const { token } = await register(uniqueEmail(t.name));
  const { status } = await purchase(token, 'not-an-id');
  assert.equal(status, 400);
});

test('purchase rejects an inactive plan with 404', async (t) => {
  const { token } = await register(uniqueEmail(t.name));
  const { status, body } = await purchase(token, inactivePlan._id.toString());
  assert.equal(status, 404, `unexpected ${status}: ${JSON.stringify(body)}`);
  assert.equal(body.success, false);
});

test('purchase creates a Pending membership with no dates', async (t) => {
  const { token } = await register(uniqueEmail(t.name));
  const { status, body } = await purchase(token, plan._id.toString());

  assert.equal(status, 201);
  assert.equal(body.membership.status, 'Pending');
  assert.equal(body.membership.startDate, null, 'never activates before payment');
  assert.equal(body.membership.endDate, null);
  assert.equal(body.membership.remainingDays, 0);
  // Price comes from the database, not the request.
  assert.equal(body.membership.plan.price, 999);
});

test('a second purchase is rejected with 409 while one is pending', async (t) => {
  const { token } = await register(uniqueEmail(t.name));

  const first = await purchase(token, plan._id.toString());
  assert.equal(first.status, 201, 'the first purchase must be queued');

  const userId = sessions.get(token);
  // Scoped to this user: other test files create their own Pending rows in parallel,
  // so a global count would race.
  const pendingForUser = () => Membership.countDocuments({ userId, status: 'Pending' });
  assert.equal(await pendingForUser(), 1);

  const { status, body } = await purchase(token, plan._id.toString());
  assert.equal(status, 409);
  assert.match(body.message, /pending purchase/i);

  assert.equal(await pendingForUser(), 1, 'no duplicate Pending row was created');
});

test('a client-supplied price or date is ignored', async (t) => {
  const { token } = await register(uniqueEmail(t.name));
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
  const email = uniqueEmail(t.name);
  const { token } = await register(email);
  await purchase(token, plan._id.toString());
  const { status, body } = await request('/api/memberships/my-membership', {
    headers: { Authorization: `Bearer ${token}` },
  });

  assert.equal(status, 200);
  assert.equal(body.membership.status, 'Pending');
  assert.equal(body.membership.plan.name, `${TEST_PLAN_PREFIX}Active`);
});

test('users cannot see another users membership records', async (t) => {
  const owner = await register(uniqueEmail(`${t.name} owner`));
  const stranger = await register(uniqueEmail(`${t.name} stranger`));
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
