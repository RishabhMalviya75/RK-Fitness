// Serverless connection lifecycle (Vercel Stage 1): one cached MongoDB connection per process,
// shared by concurrent requests, retried after a failure, and enforced before DB-backed routes.
// Runs against the isolated test database derived from MONGO_URI, never the application one.
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const { connectDB, disconnectDB } = require('../config/db');
const { createEnsureDatabase } = require('../middleware/dbMiddleware');
const { TEST_URI, disconnectTestDb } = require('./helpers');

test.after(async () => {
  await disconnectTestDb();
});

// 1 + 4: a failed attempt is never cached, so the next request can retry and succeed.
test('a failed connection attempt is not cached and a retry succeeds', async () => {
  await assert.rejects(
    connectDB('mongodb://127.0.0.1:1/rk_fitness_unreachable', { serverSelectionTimeoutMS: 250 })
  );
  assert.equal(mongoose.connection.readyState, 0, 'the failed attempt left nothing connected');

  const connection = await connectDB(TEST_URI);
  assert.equal(connection.readyState, 1, 'the retry connected');
});

// 2: an established connection is reused, not reopened.
test('an established connection is reused', async () => {
  const first = await connectDB(TEST_URI);
  const second = await connectDB(TEST_URI);
  assert.equal(first, second, 'both calls resolve to the same connection object');
  assert.equal(mongoose.connection.readyState, 1);
});

// 3: concurrent callers share a single connection attempt.
test('concurrent callers share one connection attempt', async () => {
  await disconnectDB();
  assert.equal(mongoose.connection.readyState, 0);

  const results = await Promise.all([
    connectDB(TEST_URI),
    connectDB(TEST_URI),
    connectDB(TEST_URI),
  ]);
  for (const result of results) {
    assert.equal(result, results[0], 'every concurrent caller got the shared connection');
  }
  assert.equal(mongoose.connection.readyState, 1);
});

// 5: a connection failure is handed to the error handler and the route never runs.
test('the ensure-database middleware blocks the route when connecting fails', async () => {
  const failure = new Error('database unavailable');
  const middleware = createEnsureDatabase({
    isReady: () => false,
    connect: async () => {
      throw failure;
    },
    ensureIndexes: async () => {},
  });

  let nextArgument = 'not called';
  await middleware({}, {}, (error) => {
    nextArgument = error;
  });
  assert.equal(nextArgument, failure, 'next(error) prevents the remaining routes from running');
});

test('the ensure-database middleware connects once when disconnected', async () => {
  let connects = 0;
  let indexRuns = 0;
  const middleware = createEnsureDatabase({
    isReady: () => false,
    connect: async () => {
      connects += 1;
    },
    ensureIndexes: async () => {
      indexRuns += 1;
    },
  });

  let nextCalls = 0;
  await middleware({}, {}, () => {
    nextCalls += 1;
  });
  assert.equal(connects, 1);
  assert.equal(indexRuns, 1, 'a cold connection reconciles payment indexes once');
  assert.equal(nextCalls, 1, 'next() without an error lets the request continue');
});

test('the ensure-database middleware skips connecting when already connected', async () => {
  let connects = 0;
  let indexRuns = 0;
  const middleware = createEnsureDatabase({
    isReady: () => true,
    connect: async () => {
      connects += 1;
    },
    ensureIndexes: async () => {
      indexRuns += 1;
    },
  });

  let nextCalls = 0;
  await middleware({}, {}, () => {
    nextCalls += 1;
  });
  assert.equal(connects, 0, 'a ready connection is not reopened');
  assert.equal(indexRuns, 0, 'a warm connection does not rerun index setup');
  assert.equal(nextCalls, 1);
});

// 6: importing the app in module mode must not start a listener (standalone stays guarded).
test('the exported app still loads without starting a listener', () => {
  const app = require('../server');
  assert.equal(typeof app, 'function');
});
