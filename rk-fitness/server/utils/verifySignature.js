// Razorpay configuration and signature verification.
// No SDK is required for any of this: orders and webhooks are signed with HMAC-SHA256,
// which Node's built-in crypto provides.
const crypto = require('crypto');

const CHECKOUT_SECRET_NAME = 'RAZORPAY_KEY_SECRET';
const WEBHOOK_SECRET_NAME = 'RAZORPAY_WEBHOOK_SECRET';

const readSecret = (name) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not configured`);
  return value;
};

const getKeyId = () => readSecret('RAZORPAY_KEY_ID');

// The two signatures use different secrets over different messages. Keeping them in
// separate functions is the guard against the common "verified with the wrong secret" bug.
const hmacHex = (message, secret) =>
  crypto.createHmac('sha256', secret).update(message).digest('hex');

// Constant-time compare; unequal lengths must not short-circuit timing.
const safeEqual = (expected, received) => {
  if (typeof expected !== 'string' || typeof received !== 'string') return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(received, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
};

// Checkout handler signature: HMAC_SHA256(`${order_id}|${payment_id}`, key_secret).
const verifyCheckoutSignature = ({ orderId, paymentId, signature, secret } = {}) => {
  if (!orderId || !paymentId || !signature) return false;
  const key = secret || readSecret(CHECKOUT_SECRET_NAME);
  return safeEqual(hmacHex(`${orderId}|${paymentId}`, key), signature);
};

// Webhook signature: HMAC_SHA256(raw request body, webhook_secret) vs X-Razorpay-Signature.
// `rawBody` must be the untouched bytes; a re-serialized object will never match.
const verifyWebhookSignature = ({ rawBody, signature, secret } = {}) => {
  if (!rawBody || !signature) return false;
  const key = secret || readSecret(WEBHOOK_SECRET_NAME);
  return safeEqual(hmacHex(rawBody, key), signature);
};

module.exports = {
  CHECKOUT_SECRET_NAME,
  WEBHOOK_SECRET_NAME,
  getKeyId,
  verifyCheckoutSignature,
  verifyWebhookSignature,
  // Exported so tests (and, later, local tooling) can sign fixtures the way Razorpay does.
  signCheckoutMessage: ({ orderId, paymentId, secret }) =>
    hmacHex(`${orderId}|${paymentId}`, secret),
  signWebhookBody: ({ rawBody, secret }) => hmacHex(rawBody, secret),
};
