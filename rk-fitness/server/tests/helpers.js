// Shared test harness: an isolated test database and user accounts that are always cleaned up.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });

const mongoose = require('mongoose');

// Never touch the application database: append a test suffix to the configured URI.
const baseUri = process.env.MONGO_URI || '';
if (!baseUri) throw new Error('MONGO_URI is required to run the test suite');
// "…mongodb.net/rk_fitness?…" -> "…mongodb.net/rk_fitness_test?…"
const TEST_URI = process.env.TEST_MONGO_URI || baseUri.replace(/(:\/\/[^/]+\/)([^/?]+)/, '$1$2_test');
if (TEST_URI === baseUri) throw new Error('Could not derive a separate test database from MONGO_URI');

// Tests must never depend on a real secret being configured.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-secret-do-not-use-in-production';
process.env.JWT_EXPIRES_IN = '1h';
process.env.NODE_ENV = 'test';

const TEST_EMAIL_PATTERN = /^test\.[a-z0-9._-]+@example\.test$/;

const connectTestDb = async () => {
  await mongoose.connect(TEST_URI, { serverSelectionTimeoutMS: 15000 });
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

const stopServer = async (server) => new Promise((resolve) => server.close(resolve));

module.exports = {
  TEST_URI,
  TEST_EMAIL_PATTERN,
  connectTestDb,
  disconnectTestDb,
  cleanupUsers,
  startServer,
  stopServer,
};
