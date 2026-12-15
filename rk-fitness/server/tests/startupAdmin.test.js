// Optional startup admin provisioning (Render runs the startup block; Vercel does not).
// Pure logic with stubs - no database is touched.
const test = require('node:test');
const assert = require('node:assert/strict');

const { maybeSeedAdmin } = require('../utils/startupAdmin');

const captureLog = () => {
  const lines = [];
  return {
    lines,
    log: (message) => lines.push(`log:${message}`),
    warn: (message) => lines.push(`warn:${message}`),
  };
};

test('both variables present runs the existing idempotent seed', async () => {
  const calls = [];
  const log = captureLog();
  const result = await maybeSeedAdmin({
    env: { ADMIN_EMAIL: 'admin@example.test', ADMIN_PASSWORD: 'startup-password' },
    seed: async () => {
      calls.push('seed');
      return { email: 'admin@example.test', created: false };
    },
    log,
  });

  assert.equal(calls.length, 1);
  assert.equal(result.status, 'exists');
  assert.equal(log.lines.some((line) => line.includes('Admin account seeded')), false);
});

test('both variables present and a new admin is created logs the seed', async () => {
  const log = captureLog();
  const result = await maybeSeedAdmin({
    env: { ADMIN_EMAIL: 'admin@example.test', ADMIN_PASSWORD: 'startup-password' },
    seed: async () => ({ email: 'admin@example.test', created: true }),
    log,
  });

  assert.equal(result.status, 'created');
  assert.equal(log.lines.some((line) => line.includes('Admin account seeded')), true);
});

test('both absent skips seeding harmlessly', async () => {
  const calls = [];
  const log = captureLog();
  const result = await maybeSeedAdmin({
    env: {},
    seed: async () => {
      calls.push('seed');
    },
    log,
  });

  assert.equal(calls.length, 0);
  assert.equal(result.status, 'skipped');
  assert.equal(log.lines.some((line) => line.startsWith('log:') && line.includes('skipped')), true);
});

test('only one present warns and skips without exposing the value', async () => {
  const calls = [];
  const log = captureLog();
  const result = await maybeSeedAdmin({
    env: { ADMIN_EMAIL: 'admin@example.test' },
    seed: async () => {
      calls.push('seed');
    },
    log,
  });

  assert.equal(calls.length, 0);
  assert.equal(result.status, 'incomplete');
  const output = log.lines.join('\n');
  assert.match(output, /both ADMIN_EMAIL and ADMIN_PASSWORD/);
  assert.equal(output.includes('admin@example.test'), false, 'the configured value is never logged');

  const passwordOnly = await maybeSeedAdmin({
    env: { ADMIN_PASSWORD: 'startup-password' },
    seed: async () => {
      calls.push('seed');
    },
    log: captureLog(),
  });
  assert.equal(passwordOnly.status, 'incomplete');
  assert.equal(calls.length, 0);
});
