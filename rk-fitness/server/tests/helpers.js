// Shared test harness: each test file runs against its own database, and its user
// accounts are cleaned up.
const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const mongoose = require('mongoose');

// Never touch the application database. Test files run in parallel, so each file
// derives a stable database name from its own filename.
const suiteFile = (require.main && require.main.filename) || process.argv[1] || '';
const suiteName = path
  .basename(suiteFile)
  .replace(/\.[cm]?js$/, '')
  .replace(/\.test$/, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '_')
  .replace(/^_+|_+$/g, '');
if (!suiteName) {
  throw new Error('Could not determine the test suite name for database isolation');
}

// MONGO_URI is the application URI; TEST_MONGO_URI optionally overrides the base
// test URI. The database name always gets a "_test_<suite>" suffix.
const baseUri = process.env.TEST_MONGO_URI || process.env.MONGO_URI || '';
if (!baseUri) throw new Error('MONGO_URI is required to run the test suite');
// "…mongodb.net/rk_fitness?…" -> "…mongodb.net/rk_fitness_test_auth?…"
const TEST_URI = baseUri.replace(/(:\/\/[^/]+\/)([^/?]+)/, (match, prefix, databaseName) => {
  const baseName = databaseName.replace(/_test$/, '');
  const isolatedName = `${baseName}_test_${suiteName}`;
  if (isolatedName.length > 63) {
    throw new Error('Derived test database name is too long');
  }
  return `${prefix}${isolatedName}`;
});
if (TEST_URI === baseUri) throw new Error('Could not derive a separate test database from MONGO_URI');

// Tests must never depend on a real secret being configured.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-secret-do-not-use-in-production';
process.env.JWT_EXPIRES_IN = '1h';
process.env.NODE_ENV = 'test';

const TEST_EMAIL_PATTERN = /^test\.[a-z0-9._-]+@example\.test$/;

const { ensurePaymentIndexes } = require('../config/paymentIndexes');

const connectTestDb = async () => {
  // NODE_ENV is 'test' here (set above), so db.js's test-only maxPoolSize applies to the
  // process-wide connection; capping the pool at two connections per test process keeps the
  // M0 handshake count low.
  await mongoose.connect(TEST_URI, { serverSelectionTimeoutMS: 15000, maxPoolSize: 2 });
  await ensurePaymentIndexes();
  return mongoose.connection;
};

const disconnectTestDb = async () => {
  if (mongoose.connection.readyState !== 0) await mongoose.connection.close();
};

const cleanupUsers = async () => {
  const User = require('../models/User');
  await User.deleteMany({ email: { $regex: /^test\./ } });
};

const startServer = async (app, port = 0) => {
  const http = require('http');
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(port, resolve));
  server.baseUrl = `http://127.0.0.1:${server.address().port}`;
  return server;
};

const stopServer = async (server) => {
  // Teardown can run even when a before hook failed before the server started.
  if (!server || !server.listening) return;
  await new Promise((resolve) => server.close(resolve));
};

module.exports = {
  TEST_URI,
  TEST_EMAIL_PATTERN,
  connectTestDb,
  disconnectTestDb,
  cleanupUsers,
  startServer,
  stopServer,
};
