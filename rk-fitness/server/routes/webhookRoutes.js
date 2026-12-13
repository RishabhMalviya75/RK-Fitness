// Public webhook route. Mounted BEFORE the protected /api/payments router in server.js:
// paymentRoutes applies `router.use(protect)` to everything under its prefix, and Razorpay
// cannot send a user JWT — the signature over the raw body is the authentication here.
const express = require('express');
const rateLimit = require('express-rate-limit');
const { receiveWebhook } = require('../controllers/webhookController');

const router = express.Router();

// Cheap first line of defence for an unauthenticated endpoint; real verification is the HMAC.
const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many webhook requests' },
});

router.post('/webhook', webhookLimiter, receiveWebhook);

module.exports = router;
