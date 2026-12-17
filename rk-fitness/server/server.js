const express = require('express');
const dotenv = require('dotenv');
const cors = require('cors');
const helmet = require('helmet');

const { buildCorsOptions } = require('./config/cors');
const { connectDB, getDbState } = require('./config/db');
const { ensurePaymentIndexes } = require('./config/paymentIndexes');
const { getPublicPaymentStatus } = require('./config/payments');
const { createEnsureDatabase } = require('./middleware/dbMiddleware');
const { notFound, errorHandler } = require('./middleware/errorMiddleware');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const planRoutes = require('./routes/planRoutes');
const membershipRoutes = require('./routes/membershipRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const webhookRoutes = require('./routes/webhookRoutes');
const adminRoutes = require('./routes/adminRoutes');
const { maybeSeedAdmin } = require('./utils/startupAdmin');

dotenv.config();

const app = express();
// Render/Vercel terminate TLS at exactly one reverse proxy in front of the app. Trusting
// that single hop makes req.ip the proxy-appended client address (a client-supplied
// X-Forwarded-For prefix is ignored), which keeps rate limiting accurate and unspoofable.
// `true` would trust every hop and let clients forge their IP.
app.set('trust proxy', 1);
const PORT = process.env.PORT || 5000;

app.use(helmet());
app.use(cors(buildCorsOptions()));
// Raw body for Razorpay webhooks must be parsed before express.json (Phase 6).
// `rawBody` keeps the untouched bytes: a webhook signature only matches the exact payload.
app.use(
  express.json({
    limit: '1mb',
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  })
);

app.get('/api/health', (req, res) => {
  const database = getDbState();
  res.status(200).json({
    success: true,
    service: 'rk-fitness-server',
    status: 'ok',
    database,
    payments: getPublicPaymentStatus(),
    timestamp: new Date().toISOString(),
  });
});

// Health stays above this line so it can always report the database state, even when it is
// unreachable. Every route below needs MongoDB: on a serverless host this establishes the
// cached connection first (a no-op when already connected, as in standalone mode).
app.use(createEnsureDatabase());

// Public and signature-verified; must come before the /api/payments router, which requires a JWT.
app.use('/api/payments', webhookRoutes);

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/plans', planRoutes);
app.use('/api/memberships', membershipRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/admin', adminRoutes);

app.use(notFound);
app.use(errorHandler);

if (require.main === module) {
  const start = async () => {
    let connected = false;
    try {
      await connectDB();
      connected = true;
      console.log('MongoDB connected');
      try {
        await ensurePaymentIndexes();
      } catch (error) {
        console.error(`Payment index reconciliation failed: ${error.message}`);
      }
    } catch (error) {
      console.error(`MongoDB connection failed: ${error.message}`);
      process.exitCode = 1;
    }

    // Optional provisioning, separate from the connection: a missing or partial admin
    // configuration is skipped with a log (never sets process.exitCode, never blocks the
    // server), and a seeding failure is reported without stopping the API either.
    if (connected) {
      try {
        await maybeSeedAdmin();
      } catch (error) {
        console.error(`Admin seeding failed: ${error.message}`);
      }
    }

    app.listen(PORT, () => {
      console.log(`RK Fitness server listening on port ${PORT}`);
    });
  };

  start();
}

module.exports = app;
