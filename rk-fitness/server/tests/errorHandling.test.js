// Stage 9.3: request-body parser failures and unexpected errors must never leak internals.
// The malformed/oversized requests fail in express.json before any route or database work.
const test = require('node:test');
const assert = require('node:assert/strict');

const app = require('../server');
const Plan = require('../models/Plan');
const User = require('../models/User');
const { connectTestDb, disconnectTestDb, startServer, stopServer } = require('./helpers');

const RUN = `${Date.now().toString(36)}`;
const TEST_EMAIL_RE = /^test\.errors\./;
let server;
let baseUrl;

const request = async (path, options = {}) => {
  const response = await fetch(`${baseUrl}${path}`, options);
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch (error) {
    body = text;
  }
  return { status: response.status, body, text };
};

const postJson = (path, body) =>
  request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  });

const assertSafeErrorShape = (result) => {
  assert.deepEqual(Object.keys(result.body).sort(), ['message', 'success']);
  assert.equal(result.body.success, false);
  const raw = JSON.stringify(result.body);
  assert.ok(!/\bat\s+.*\.js:\d+/i.test(raw), 'no stack trace');
  assert.ok(!/[A-Za-z]:\\|\/server\/|\/node_modules\//i.test(raw), 'no internal path');
  assert.ok(!/mongodb|mongoose|ECONNREFUSED|key_secret|password/i.test(raw), 'no infrastructure detail');
};

test.before(async () => {
  await connectTestDb();
  server = await startServer(app);
  baseUrl = server.baseUrl;
});

test.after(async () => {
  await User.deleteMany({ email: TEST_EMAIL_RE });
  await stopServer(server);
  await disconnectTestDb();
});

test('malformed JSON is a 400 with a safe message and no body fragment', async () => {
  const marker = `stage93-${RUN}-should-not-leak`;
  const result = await postJson('/api/auth/login', `{"email":"${marker}","password":`);

  assert.equal(result.status, 400);
  assertSafeErrorShape(result);
  assert.equal(result.body.message, 'Malformed JSON in request body');
  assert.equal(result.text.includes(marker), false);
  assert.equal(result.text.includes('Unexpected end of JSON input'), false);
  assert.equal(await User.countDocuments({ email: { $regex: marker } }), 0, 'no route or write ran');
});

test('a body over the 1 MB limit is a 413 with a safe message', async () => {
  const padding = `${RUN}-`.padEnd(1024 * 1024 + 2048, 'x');
  const result = await postJson('/api/auth/login', JSON.stringify({ email: 'test.errors.large@example.test', padding }));

  assert.equal(result.status, 413);
  assertSafeErrorShape(result);
  assert.equal(result.body.message, 'Request body exceeds the 1 MB limit');
  assert.equal(result.text.includes('payload'), false);
  assert.equal(result.text.includes('request entity too large'), false);
  assert.equal(result.text.length < 500, true, 'only the tiny error body is returned');
});

test('an unexpected application error is a generic 500 with no internal detail', async () => {
  const originalFind = Plan.find;
  Plan.find = () => {
    throw new Error('connect ECONNREFUSED 10.0.0.1:27017 C:\\app\\server\\config\\db.js?key_secret=hidden');
  };
  let result;
  try {
    result = await request('/api/plans');
  } finally {
    Plan.find = originalFind;
  }

  assert.equal(result.status, 500);
  assertSafeErrorShape(result);
  assert.equal(result.body.message, 'Internal server error');
  assert.equal(result.text.includes('ECONNREFUSED'), false);
  assert.equal(result.text.includes('key_secret'), false);
  assert.equal(result.text.includes('hidden'), false);
});

test('existing 404, 401 and validation responses keep their meaning', async () => {
  const missing = await request('/api/does-not-exist');
  assert.equal(missing.status, 404);
  assert.deepEqual(missing.body, { success: false, message: 'Route not found' });

  const unauthenticated = await request('/api/memberships/history');
  assert.equal(unauthenticated.status, 401);

  const invalidId = await request('/api/plans/not-an-object-id');
  assert.equal(invalidId.status, 400);
  assert.deepEqual(invalidId.body, { success: false, message: 'Invalid plan id' });
});
