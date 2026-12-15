// Serverless hosts (Vercel) import the Express app instead of running the standalone
// startup block in server.js, so no MongoDB connection exists until a request needs one.
// This middleware establishes the cached connection first; a failure goes to the existing
// error handler, which answers a sanitized 500 and never lets the route run without a database.
const mongoose = require('mongoose');
const { connectDB } = require('../config/db');
const { ensurePaymentIndexes } = require('../config/paymentIndexes');

// readyState 1 = connected, 2 = connecting (another request is opening the connection).
const isConnectionReady = () => [1, 2].includes(mongoose.connection.readyState);

const createEnsureDatabase = ({
  connect = connectDB,
  isReady = isConnectionReady,
  ensureIndexes = ensurePaymentIndexes,
} = {}) =>
  async function ensureDatabase(req, res, next) {
    try {
      if (isReady()) return next();
      await connect();
      // One-time idempotent index reconciliation on a cold serverless connection.
      if (ensureIndexes) await ensureIndexes();
      return next();
    } catch (error) {
      // Express skips every remaining route when next receives an error.
      return next(error);
    }
  };

module.exports = { createEnsureDatabase };
