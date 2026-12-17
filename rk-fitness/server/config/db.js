const mongoose = require('mongoose');

// Vercel may reuse one Node.js process across many requests (warm invocations), and several
// requests can run concurrently inside it. Cache the in-flight connect() promise on `global`
// so every caller shares a single connection attempt instead of opening its own.
const CACHE_KEY = '__rkFitnessMongoConnect';

const getCache = () => {
  if (!global[CACHE_KEY]) global[CACHE_KEY] = { promise: null };
  return global[CACHE_KEY];
};

const connectDB = async (uri = process.env.MONGO_URI, options = {}) => {
  const cache = getCache();

  // Already connected: a warm invocation, the standalone startup, or a test harness that
  // connected through mongoose directly.
  if (mongoose.connection.readyState === 1) return mongoose.connection;

  if (cache.promise) {
    // Share the attempt already in flight. Its own catch de-caches a rejection, so a
    // failure propagates to this caller instead of being retried here.
    const connection = await cache.promise;
    if (mongoose.connection.readyState === 1) return connection;
    // The cached attempt belongs to a connection that was closed since: retry below.
    cache.promise = null;
  }

  if (!uri) {
    throw new Error('MONGO_URI is not configured');
  }

  mongoose.set('strictQuery', true);
  // Tests run many suites against an M0 cluster whose connection ceiling is small; capping
  // the pool at two connections per process keeps the handshake count bounded. Production
  // and development keep the driver defaults.
  const testOptions = process.env.NODE_ENV === 'test' ? { maxPoolSize: 2 } : {};
  const attempt = mongoose
    .connect(uri, { serverSelectionTimeoutMS: 10000, ...testOptions, ...options })
    .then((instance) => instance.connection)
    .catch((error) => {
      // Never cache a failure: the next request must be able to retry.
      if (cache.promise === attempt) cache.promise = null;
      throw error;
    });
  cache.promise = attempt;
  return attempt;
};

const disconnectDB = async () => {
  // Drop the cached attempt so a later connectDB() opens a fresh connection.
  getCache().promise = null;
  await mongoose.connection.close();
};

const getDbState = () => {
  const states = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  return states[mongoose.connection.readyState] || 'unknown';
};

module.exports = { connectDB, disconnectDB, getDbState };
