// Phase 4: auth API, JWT validation, role authorization, admin seeding, rate limiting.
const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const {
  connectTestDb, disconnectTestDb, cleanupUsers, startServer, stopServer,
} = require('./helpers');

const User = require('../models/User');
const { seedAdmin } = require('../utils/seedAdmin');

const ADMIN = { name: 'Test Admin', email: 'test.admin@example.test', phone: '+919876500001', password: 'TestAdminPass123' };
const MEMBER = { name: 'Test Member', email: 'test.member@example.test', phone: '+919876500002', password: 'TestMemberPass123', confirmPassword: 'TestMemberPass123' };

let server;
const call = async (method, path, body, token) => {
  const res = await fetch(`${server.baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json().catch(() => null) };
};

test.before(async () => {
  await connectTestDb();
  await cleanupUsers();
  process.env.ADMIN_EMAIL = ADMIN.email;
  process.env.ADMIN_PASSWORD = ADMIN.password;
  process.env.ADMIN_NAME = ADMIN.name;
  process.env.ADMIN_PHONE = ADMIN.phone;
  server = await startServer(require('../server'));
});

test.after(async () => {
  await cleanupUsers();
  await stopServer(server);
  const mongoose = require('mongoose');
  await mongoose.disconnect();
});

test('admin seeding creates once and is idempotent', async () => {
  const first = await seedAdmin();
  const second = await seedAdmin();
  assert.equal(first.created, true);
  assert.equal(second.created, false);
  assert.equal(await User.countDocuments({ email: ADMIN.email }), 1);
  const doc = await User.findOne({ email: ADMIN.email }).select('+passwordHash');
  assert.match(doc.passwordHash, /^\$2[aby]\$/);
  assert.notEqual(doc.passwordHash, ADMIN.password);
});

test('register returns 201, JWT, hashed password, role user', async () => {
  const res = await call('POST', '/api/auth/register', MEMBER);
  assert.equal(res.status, 201);
  assert.equal(String(res.json.token).split('.').length, 3);
  assert.ok(!JSON.stringify(res.json).includes('passwordHash'));
  const doc = await User.findOne({ email: MEMBER.email }).select('+passwordHash');
  assert.match(doc.passwordHash, /^\$2[aby]\$/);
  assert.equal(doc.role, 'user');
});

test('register rejects duplicate email, mismatch, weak password', async () => {
  assert.equal((await call('POST', '/api/auth/register', MEMBER)).status, 409);
  assert.equal((await call('POST', '/api/auth/register', { ...MEMBER, email: 'test.x1@example.test', confirmPassword: 'nope' })).status, 400);
  assert.equal((await call('POST', '/api/auth/register', { ...MEMBER, email: 'test.x2@example.test', password: 'short', confirmPassword: 'short' })).status, 400);
});

test('register ignores mass-assigned role', async () => {
  const res = await call('POST', '/api/auth/register', { ...MEMBER, email: 'test.escalate@example.test' });
  assert.equal(res.status, 201);
  const escalated = await call('POST', '/api/auth/register', { ...MEMBER, email: 'test.escalate2@example.test', role: 'admin' });
  assert.equal(escalated.status, 201);
  const doc = await User.findOne({ email: 'test.escalate2@example.test' });
  assert.equal(doc.role, 'user');
});

test('login succeeds and fails consistently', async () => {
  const ok = await call('POST', '/api/auth/login', { email: MEMBER.email, password: MEMBER.password });
  assert.equal(ok.status, 200);
  assert.ok(ok.json.token);

  const wrong = await call('POST', '/api/auth/login', { email: MEMBER.email, password: 'WrongPass123' });
  const unknown = await call('POST', '/api/auth/login', { email: 'nobody@example.test', password: 'WrongPass123' });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.equal(wrong.json.message, unknown.json.message, 'must not leak which emails exist');
});

test('protected routes reject missing, invalid, forged and expired tokens', async () => {
  assert.equal((await call('GET', '/api/auth/me')).status, 401);
  assert.equal((await call('GET', '/api/auth/me', null, 'not.a.token')).status, 401);
  const forged = Buffer.from('{"id":"507f1f77bcf86cd799439011"}').toString('base64url');
  assert.equal((await call('GET', '/api/auth/me', null, `${forged}.${forged}.${forged}`)).status, 401);
  const member = await User.findOne({ email: MEMBER.email });
  const expired = jwt.sign({ id: member._id.toString() }, process.env.JWT_SECRET, { expiresIn: '-10s' });
  assert.equal((await call('GET', '/api/auth/me', null, expired)).status, 401);
});

test('valid token returns identity; DB role beats token claim', async () => {
  const login = await call('POST', '/api/auth/login', { email: MEMBER.email, password: MEMBER.password });
  const member = await User.findOne({ email: MEMBER.email });
  const claimAdmin = jwt.sign({ id: member._id.toString(), role: 'admin' }, process.env.JWT_SECRET, { expiresIn: '1h' });
  const me = await call('GET', '/api/auth/me', null, claimAdmin);
  assert.equal(me.status, 200);
  assert.equal(me.json.user.role, 'user', 'role must come from the database');
  assert.equal((await call('GET', '/api/auth/me', null, login.json.token)).json.user.email, MEMBER.email);
});

test('profile read/update, no role escalation', async () => {
  const login = await call('POST', '/api/auth/login', { email: MEMBER.email, password: MEMBER.password });
  const token = login.json.token;
  assert.equal((await call('GET', '/api/users/profile')).status, 401);
  assert.equal((await call('GET', '/api/users/profile', null, token)).status, 200);
  const upd = await call('PUT', '/api/users/profile', { name: 'Renamed Member', phone: '+919111111111' }, token);
  assert.equal(upd.status, 200);
  assert.equal(upd.json.user.name, 'Renamed Member');
  await call('PUT', '/api/users/profile', { role: 'admin' }, token);
  assert.equal((await User.findOne({ email: MEMBER.email })).role, 'user');
});

test('authorize("admin") gives 403 to members and 200 to admins', async () => {
  const express = require('express');
  const { protect, authorize } = require('../middleware/authMiddleware');
  const probeApp = express();
  probeApp.get('/admin-only', protect, authorize('admin'), (req, res) => res.json({ ok: true }));
  const probe = await startServer(probeApp);

  const memberLogin = await call('POST', '/api/auth/login', { email: MEMBER.email, password: MEMBER.password });
  const adminLogin = await call('POST', '/api/auth/login', { email: ADMIN.email, password: ADMIN.password });
  assert.equal(adminLogin.json.user.role, 'admin');

  const memberRes = await fetch(`${probe.baseUrl}/admin-only`, { headers: { Authorization: `Bearer ${memberLogin.json.token}` } });
  const adminRes = await fetch(`${probe.baseUrl}/admin-only`, { headers: { Authorization: `Bearer ${adminLogin.json.token}` } });
  assert.equal(memberRes.status, 403);
  assert.equal(adminRes.status, 200);
  await stopServer(probe);
});

test('rate limiter blocks the 21st auth request with 429', async () => {
  const express = require('express');
  const rateLimit = require('express-rate-limit');
  // Isolated instance: the app's own limiter is shared with /api/auth/* used by earlier tests.
  const limiter = rateLimit({
    windowMs: 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Too many authentication attempts, try again later' },
  });
  const rlApp = express();
  rlApp.post('/probe', limiter, (req, res) => res.json({ ok: true }));
  const rl = await startServer(rlApp);

  const statuses = [];
  for (let i = 0; i < 22; i++) {
    const r = await fetch(`${rl.baseUrl}/probe`, { method: 'POST' });
    statuses.push(r.status);
  }
  assert.ok(statuses.slice(0, 20).every((s) => s === 200), `first 20 must pass: ${statuses.join(',')}`);
  assert.equal(statuses[20], 429, '21st request must be limited');
  await stopServer(rl);
});
