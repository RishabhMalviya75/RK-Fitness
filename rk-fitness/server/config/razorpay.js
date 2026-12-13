// Razorpay client configuration. Pure env reads, no network, so it is unit-testable
// without credentials and never prints secret values.
const { getKeyId } = require('../utils/verifySignature');

const DEFAULT_CURRENCY = 'INR';

// Razorpay accepts amounts in the smallest currency unit (paise for INR).
const toMinorUnits = (amountMajor) => {
  if (typeof amountMajor !== 'number' || !Number.isFinite(amountMajor) || amountMajor < 0) {
    throw new Error('Amount must be a non-negative number');
  }
  return Math.round(amountMajor * 100);
};

const getConfig = () => ({
  keyId: getKeyId(),
  currency: DEFAULT_CURRENCY,
});

// Guard for Stage 2: the server must never talk to live Razorpay from a test run.
const isTestMode = () => {
  const keyId = getKeyId();
  return keyId.startsWith('rzp_test_');
};

let client = null;

// The key secret stays on the server; only getKeyId()'s value is ever sent to the client.
// The client is created lazily so importing a controller never requires credentials.
const getClient = () => {
  if (client) return client;
  const keyId = getKeyId();
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keySecret) throw new Error('RAZORPAY_KEY_SECRET is not configured');
  const Razorpay = require('razorpay');
  client = new Razorpay({ key_id: keyId, key_secret: keySecret });
  return client;
};

// Tests swap in a stub instead of mocking the SDK's internals.
const setClient = (stub) => {
  client = stub;
};

module.exports = {
  DEFAULT_CURRENCY,
  toMinorUnits,
  getConfig,
  isTestMode,
  getClient,
  setClient,
  getKeyId,
};
