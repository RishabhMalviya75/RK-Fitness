// One-time admin provisioning (Phase 10, Stage 10.3B): create-only semantics, explicit
// collision failure, duplicate-key race handling and the CLI's configuration/secret hygiene.
// Runs against the isolated test database derived from MONGO_URI, never the application one.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const bcrypt = require('bcryptjs');

const User = require('../models/User');
const { seedAdmin } = require('../utils/seedAdmin');
const { connectTestDb, disconnectTestDb, TEST_URI } = require('./helpers');

const RUN = Date.now().toString(36);
const TEST_EMAIL_RE = /^test\.seedadmin\./;
const uniqueEmail = (label) => `test.seedadmin.${RUN}.${label}@example.test`;

const SCRIPT = path.join(__dirname, '..', 'scripts', 'seedAdmin.js');
const SERVER_ROOT = path.join(__dirname, '..');

// Sets env values for one test and returns a restore function.
const withAdminEnv = (values) => {
  const previous = {};
  for (const [key, value] of Object.entries(values)) {
    previous[key] = process.env[key];
    process.env[key] = value;
  }
  return () => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
};

test.before(async () => {
  await connectTestDb();
});

test.after(async () => {
  await User.deleteMany({ email: TEST_EMAIL_RE });
  await disconnectTestDb();
});

test('first execution creates the administrator with a bcrypt password hash', async () => {
  const email = uniqueEmail('first');
  const restore = withAdminEnv({
    ADMIN_EMAIL: email,
    ADMIN_PASSWORD: 'first-run-password',
    ADMIN_NAME: 'Seed Admin',
    ADMIN_PHONE: '+919999999993',
  });
  let result;
  try {
    result = await seedAdmin();
  } finally {
    restore();
  }

  assert.equal(result.created, true);
  assert.equal(result.email, email);

  const doc = await User.findOne({ email }).select('+passwordHash');
  assert.equal(doc.role, 'admin');
  assert.match(doc.passwordHash, /^\$2[aby]\$/);
  assert.equal(await bcrypt.compare('first-run-password', doc.passwordHash), true);
});

test('repeated execution never modifies the existing password hash or role', async () => {
  const email = uniqueEmail('repeat');

  const first = withAdminEnv({ ADMIN_EMAIL: email, ADMIN_PASSWORD: 'original-password' });
  try {
    assert.equal((await seedAdmin()).created, true);
  } finally {
    first();
  }
  const before = await User.findOne({ email }).select('+passwordHash');

  const second = withAdminEnv({ ADMIN_EMAIL: email, ADMIN_PASSWORD: 'different-password' });
  try {
    assert.equal((await seedAdmin()).created, false);
  } finally {
    second();
  }

  const after = await User.findOne({ email }).select('+passwordHash');
  assert.equal(after.passwordHash, before.passwordHash, 'the password hash is untouched');
  assert.equal(after.role, 'admin');
  assert.equal(await bcrypt.compare('different-password', after.passwordHash), false);
});

test('an existing normal-user account with the admin email fails explicitly', async () => {
  const email = uniqueEmail('collision');
  const member = await User.create({
    name: 'Member',
    email,
    phone: '+919999999994',
    passwordHash: 'member-hash',
    role: 'user',
  });

  const restore = withAdminEnv({ ADMIN_EMAIL: email, ADMIN_PASSWORD: 'collision-password' });
  try {
    await assert.rejects(seedAdmin(), /not an administrator/);
  } finally {
    restore();
  }

  const after = await User.findById(member._id).select('+passwordHash');
  assert.equal(after.role, 'user', 'the member is never promoted implicitly');
  assert.equal(after.passwordHash, 'member-hash', 'the member password is never overwritten');
});

test('a duplicate-key race verifies the winning account instead of overwriting it', async () => {
  const email = uniqueEmail('race');
  const restore = withAdminEnv({ ADMIN_EMAIL: email, ADMIN_PASSWORD: 'race-password' });
  const originalCreate = User.create;

  // Simulate the concurrent run committing its row between our read and our insert.
  User.create = async function (doc) {
    await originalCreate.call(User, { ...doc, passwordHash: 'winner-hash' });
    const duplicate = new Error('E11000 duplicate key error');
    duplicate.code = 11000;
    throw duplicate;
  };

  let result;
  try {
    result = await seedAdmin();
  } finally {
    User.create = originalCreate;
    restore();
  }

  assert.equal(result.created, false);
  const doc = await User.findOne({ email }).select('+passwordHash');
  assert.equal(doc.role, 'admin');
  assert.equal(doc.passwordHash, 'winner-hash', 'the winner is never overwritten');
});

test('the CLI exits non-zero when required configuration is missing', () => {
  // Empty strings are defined, so dotenv will not refill them from server/.env.
  const result = spawnSync(process.execPath, [SCRIPT], {
    cwd: SERVER_ROOT,
    env: { ...process.env, MONGO_URI: '', ADMIN_EMAIL: '', ADMIN_PASSWORD: '' },
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.equal(result.status, 1);
  assert.match(
    result.stderr,
    /missing required environment variables: MONGO_URI, ADMIN_EMAIL, ADMIN_PASSWORD/
  );
});

test('the CLI provisions once against the test database and prints no secrets', async () => {
  const email = uniqueEmail('cli');
  const password = 'cli-only-password';
  const result = spawnSync(process.execPath, [SCRIPT], {
    cwd: SERVER_ROOT,
    env: { ...process.env, MONGO_URI: TEST_URI, ADMIN_EMAIL: email, ADMIN_PASSWORD: password },
    encoding: 'utf8',
    timeout: 120000,
  });

  assert.equal(result.status, 0, result.stderr);
  const output = `${result.stdout}${result.stderr}`;
  assert.match(output, /Admin account created/);

  const doc = await User.findOne({ email }).select('+passwordHash');
  assert.equal(doc.role, 'admin');

  // None of the sensitive values may appear in the CLI output.
  assert.equal(output.includes(password), false, 'the password is not printed');
  assert.equal(output.includes(TEST_URI), false, 'the connection string is not printed');
  assert.equal(output.includes(doc.passwordHash), false, 'the hash is not printed');
});
