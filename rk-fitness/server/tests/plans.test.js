// Plans API tests. Runs against the isolated test database derived in helpers.js.
const test = require('node:test');
const assert = require('node:assert/strict');

const app = require('../server');
const Plan = require('../models/Plan');
const {
  connectTestDb,
  disconnectTestDb,
  startServer,
  stopServer,
} = require('./helpers');

const TEST_PLAN_PREFIX = 'Test Plan ';

let server;
let baseUrl;

const request = async (path, options = {}) => {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};

test.before(async () => {
  await connectTestDb();
  await Plan.deleteMany({ name: { $regex: `^${TEST_PLAN_PREFIX}` } });
  server = await startServer(app);
  baseUrl = server.baseUrl;
});

test.after(async () => {
  await Plan.deleteMany({ name: { $regex: `^${TEST_PLAN_PREFIX}` } });
  await stopServer(server);
  await disconnectTestDb();
});

test('GET /api/plans returns only active plans, sorted by duration', async () => {
  const inactive = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Retired`,
    durationInMonths: 2,
    price: 500,
    description: 'Inactive plan',
    isActive: false,
  });
  const active = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Active`,
    durationInMonths: 3,
    price: 1500,
    description: 'Active plan',
    benefits: ['Access'],
    isRecommended: true,
  });

  const { status, body } = await request('/api/plans');
  assert.equal(status, 200);
  assert.equal(body.success, true);

  const ids = body.plans.map((p) => p.id);
  assert.ok(ids.includes(active._id.toString()), 'active plan is listed');
  assert.ok(!ids.includes(inactive._id.toString()), 'inactive plan is hidden');

  const durations = body.plans.map((p) => p.durationInMonths);
  assert.deepEqual(durations, [...durations].sort((a, b) => a - b), 'sorted by duration');

  const found = body.plans.find((p) => p.id === active._id.toString());
  assert.equal(found.isRecommended, true);
  assert.equal(found.price, 1500);
});

test('GET /api/plans/:id returns a single plan without leaking internals', async () => {
  const plan = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Single`,
    durationInMonths: 1,
    price: 999,
    description: 'Single plan',
    benefits: ['Floor access'],
  });

  const { status, body } = await request(`/api/plans/${plan._id}`);
  assert.equal(status, 200);
  assert.equal(body.plan.name, `${TEST_PLAN_PREFIX}Single`);
  assert.equal(body.plan.isRecommended, false, 'defaults to not recommended');
  assert.equal(body.plan.__v, undefined);
});

test('GET /api/plans/:id rejects a malformed id with 400', async () => {
  const { status, body } = await request('/api/plans/not-an-object-id');
  assert.equal(status, 400);
  assert.equal(body.success, false);
});

test('GET /api/plans/:id returns 404 for an unknown id', async () => {
  const { status } = await request('/api/plans/64b7f0c2f1a2b3c4d5e6f7a8');
  assert.equal(status, 404);
});

test('GET /api/plans/:id returns 404 for an inactive plan', async () => {
  const plan = await Plan.create({
    name: `${TEST_PLAN_PREFIX}Hidden`,
    durationInMonths: 12,
    price: 100,
    description: 'Inactive single',
    isActive: false,
  });

  const { status } = await request(`/api/plans/${plan._id}`);
  assert.equal(status, 404);
});
