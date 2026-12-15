const express = require('express');
const dotenv = require('dotenv');
const cors = require('cors');
const helmet = require('helmet');

const { buildCorsOptions } = require('./config/cors');
const { connectDB, getDbState } = require('./config/db');
const { createEnsureDatabase } = require('./middleware/dbMiddleware');
const { notFound, errorHandler } = require('./middleware/errorMiddleware');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const planRoutes = require('./routes/planRoutes');
const membershipRoutes = require('./routes/membershipRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const webhookRoutes = require('./routes/webhookRoutes');
const adminRoutes = require('./routes/adminRoutes');
const { seedAdmin } = require('./utils/seedAdmin');

dotenv.config();

const app = express();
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
    try {
      await connectDB();
      console.log('MongoDB connected');
      const admin = await seedAdmin();
      if (admin.created) console.log('Admin account seeded');
    } catch (error) {
      console.error(`MongoDB connection failed: ${error.message}`);
      process.exitCode = 1;
    }

    app.listen(PORT, () => {
      console.log(`RK Fitness server listening on port ${PORT}`);
    });
  };

  start();
}

module.exports = app;
