// Signature-verification unit tests. No database, no network, no real credentials.
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  verifyCheckoutSignature,
  verifyWebhookSignature,
  signCheckoutMessage,
  signWebhookBody,
} = require('../utils/verifySignature');
const { toMinorUnits, isTestMode, DEFAULT_CURRENCY } = require('../config/razorpay');

const KEY_SECRET = 'unit-test-key-secret';
const WEBHOOK_SECRET = 'unit-test-webhook-secret';

const ORDER = 'order_ABC123xyz';
const PAYMENT = 'pay_XYZ789abc';

test('checkout signature: a correctly signed pair verifies', () => {
  const signature = signCheckoutMessage({ orderId: ORDER, paymentId: PAYMENT, secret: KEY_SECRET });
  assert.equal(
    verifyCheckoutSignature({ orderId: ORDER, paymentId: PAYMENT, signature, secret: KEY_SECRET }),
    true
  );
});

test('checkout signature: a tampered payment id fails', () => {
  const signature = signCheckoutMessage({ orderId: ORDER, paymentId: PAYMENT, secret: KEY_SECRET });
  assert.equal(
    verifyCheckoutSignature({
      orderId: ORDER,
      paymentId: 'pay_SOMETHING_ELSE',
      signature,
      secret: KEY_SECRET,
    }),
    false
  );
});

test('checkout signature: the webhook secret must not validate a checkout signature', () => {
  const signature = signCheckoutMessage({ orderId: ORDER, paymentId: PAYMENT, secret: WEBHOOK_SECRET });
  assert.equal(
    verifyCheckoutSignature({ orderId: ORDER, paymentId: PAYMENT, signature, secret: KEY_SECRET }),
    false
  );
});

test('checkout signature: missing fields are rejected, not thrown', () => {
  assert.equal(verifyCheckoutSignature({}), false);
  assert.equal(verifyCheckoutSignature({ orderId: ORDER }), false);
  assert.equal(verifyCheckoutSignature({ orderId: ORDER, paymentId: PAYMENT }), false);
  assert.equal(verifyCheckoutSignature(undefined), false);
});

test('checkout signature: a non-hex or wrong-length signature is rejected', () => {
  assert.equal(
    verifyCheckoutSignature({ orderId: ORDER, paymentId: PAYMENT, signature: 'é', secret: KEY_SECRET }),
    false
  );
  assert.equal(
    verifyCheckoutSignature({ orderId: ORDER, paymentId: PAYMENT, signature: 'abc', secret: KEY_SECRET }),
    false
  );
});

test('webhook signature: exact raw body verifies', () => {
  const rawBody = JSON.stringify({ event: 'payment.captured', payload: { id: PAYMENT } });
  const signature = signWebhookBody({ rawBody, secret: WEBHOOK_SECRET });
  assert.equal(verifyWebhookSignature({ rawBody, signature, secret: WEBHOOK_SECRET }), true);
});

test('webhook signature: re-serialized body fails (the raw-body trap)', () => {
  const rawBody = '{"event":"payment.captured",  "payload":{"id":"pay_1"}}';
  const signature = signWebhookBody({ rawBody, secret: WEBHOOK_SECRET });
  const reserialized = JSON.stringify(JSON.parse(rawBody));
  assert.notEqual(reserialized, rawBody, 'fixture must differ only by whitespace');
  assert.equal(verifyWebhookSignature({ rawBody: reserialized, signature, secret: WEBHOOK_SECRET }), false);
  assert.equal(verifyWebhookSignature({ rawBody, signature, secret: WEBHOOK_SECRET }), true);
});

test('webhook signature: the key secret must not validate a webhook signature', () => {
  const rawBody = '{"event":"payment.captured"}';
  const signature = signWebhookBody({ rawBody, secret: KEY_SECRET });
  assert.equal(verifyWebhookSignature({ rawBody, signature, secret: WEBHOOK_SECRET }), false);
});

test('webhook signature: missing body or signature is rejected', () => {
  assert.equal(verifyWebhookSignature({}), false);
  assert.equal(verifyWebhookSignature({ rawBody: '{}' }), false);
  assert.equal(verifyWebhookSignature({ signature: 'abc' }), false);
});

test('secrets resolve from env when not passed explicitly', () => {
  const previous = { key: process.env.RAZORPAY_KEY_SECRET, hook: process.env.RAZORPAY_WEBHOOK_SECRET };
  process.env.RAZORPAY_KEY_SECRET = KEY_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
  try {
    const checkoutSig = signCheckoutMessage({ orderId: ORDER, paymentId: PAYMENT, secret: KEY_SECRET });
    assert.equal(verifyCheckoutSignature({ orderId: ORDER, paymentId: PAYMENT, signature: checkoutSig }), true);
    const hookSig = signWebhookBody({ rawBody: '{}', secret: WEBHOOK_SECRET });
    assert.equal(verifyWebhookSignature({ rawBody: '{}', signature: hookSig }), true);
  } finally {
    if (previous.key === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = previous.key;
    if (previous.hook === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = previous.hook;
  }
});

test('a missing secret fails loudly instead of verifying against undefined', () => {
  const previous = process.env.RAZORPAY_KEY_SECRET;
  delete process.env.RAZORPAY_KEY_SECRET;
  try {
    assert.throws(
      () => verifyCheckoutSignature({ orderId: ORDER, paymentId: PAYMENT, signature: 'abc' }),
      /RAZORPAY_KEY_SECRET is not configured/
    );
  } finally {
    if (previous !== undefined) process.env.RAZORPAY_KEY_SECRET = previous;
  }
});

test('amounts are converted to paise exactly once', () => {
  assert.equal(toMinorUnits(999), 99900);
  assert.equal(toMinorUnits(4999), 499900);
  assert.equal(toMinorUnits(8999), 899900);
  assert.equal(toMinorUnits(0), 0);
  assert.equal(toMinorUnits(19.99), 1999);
});

test('toMinorUnits rejects negative and non-numeric amounts', () => {
  assert.throws(() => toMinorUnits(-1), /non-negative/);
  assert.throws(() => toMinorUnits('999'), /non-negative/);
  assert.throws(() => toMinorUnits(NaN), /non-negative/);
  assert.throws(() => toMinorUnits(undefined), /non-negative/);
});

test('isTestMode only accepts rzp_test_ key ids', () => {
  const previous = process.env.RAZORPAY_KEY_ID;
  try {
    process.env.RAZORPAY_KEY_ID = 'rzp_test_ABCdef123';
    assert.equal(isTestMode(), true);
    process.env.RAZORPAY_KEY_ID = 'rzp_live_ABCdef123';
    assert.equal(isTestMode(), false);
  } finally {
    if (previous === undefined) delete process.env.RAZORPAY_KEY_ID;
    else process.env.RAZORPAY_KEY_ID = previous;
  }
});

test('currency is INR', () => {
  assert.equal(DEFAULT_CURRENCY, 'INR');
});
