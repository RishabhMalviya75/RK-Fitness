// Unit tests for sanitized Razorpay gateway error normalization. No DB or network required.
const test = require('node:test');
const assert = require('node:assert/strict');

const { normalizeRazorpayError } = require('../utils/startCheckout');

test('normalizes validation, auth, access-denied, rate-limit and gateway-server errors', () => {
  assert.deepEqual(
    normalizeRazorpayError({
      statusCode: 400,
      error: { code: 'BAD_REQUEST_ERROR', description: 'Invalid amount', reason: 'too_small', field: 'amount' },
    }),
    {
      statusCode: 400,
      category: 'validation',
      code: 'BAD_REQUEST_ERROR',
      description: 'Invalid amount',
      reason: 'too_small',
      field: 'amount',
    }
  );

  assert.equal(
    normalizeRazorpayError({ statusCode: 400, error: { code: 'BAD_REQUEST_ERROR', description: 'Access Denied' } }).category,
    'access_denied'
  );
  assert.equal(normalizeRazorpayError({ statusCode: 401 }).category, 'authentication');
  assert.equal(normalizeRazorpayError({ statusCode: 429 }).category, 'rate_limit');
  assert.equal(normalizeRazorpayError({ response: { status: 503 } }).category, 'gateway_error');
  assert.equal(normalizeRazorpayError({ response: { status: 503 } }).statusCode, 503);
});

test('normalizes network and timeout errors including nested cause.code', () => {
  const network = normalizeRazorpayError({ cause: { code: 'ECONNREFUSED' } });
  assert.equal(network.category, 'network');
  assert.equal(network.code, 'ECONNREFUSED');

  const timeout = normalizeRazorpayError({ code: 'ETIMEDOUT' });
  assert.equal(timeout.category, 'timeout');
  assert.equal(timeout.code, 'ETIMEDOUT');
});

test('falls back safely on plain errors without leaking message, headers or secrets', () => {
  const secret = 'rzp_test_secret_never_log';
  const err = Object.assign(new Error(`Secret ${secret}`), {
    statusCode: 'not-an-int',
    config: { headers: { Authorization: `Basic ${secret}` } },
    error: { code: 'C'.repeat(350), description: 'D'.repeat(350), reason: { nested: true }, field: 123 },
  });

  const normalized = normalizeRazorpayError(err);
  assert.equal(normalized.statusCode, undefined);
  assert.equal(normalized.category, 'unknown');
  assert.equal(normalized.code.length, 300);
  assert.equal(normalized.description.length, 300);
  assert.equal(normalized.reason, undefined);
  assert.equal(normalized.field, undefined);
  assert.equal(JSON.stringify(normalized).includes(secret), false);
});
