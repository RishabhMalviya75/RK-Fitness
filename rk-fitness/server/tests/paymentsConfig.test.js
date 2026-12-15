// Unit tests for the server-side payment provider configuration and Payment provider
// shape validation. No database or gateway is contacted.
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const {
  PROVIDERS,
  getPaymentProviderConfig,
  getPublicPaymentStatus,
  paymentProviderOf,
  isPaymentProviderActive,
} = require('../config/payments');
const Payment = require('../models/Payment');

const DEMO_ENV = {
  NODE_ENV: 'test',
  PAYMENT_PROVIDER: 'DEMO',
  DEMO_PAYMENTS_ENABLED: 'true',
};
const RAZORPAY_ENV = {
  NODE_ENV: 'test',
  PAYMENT_PROVIDER: 'RAZORPAY',
  RAZORPAY_KEY_ID: 'rzp_test_config_harness',
  RAZORPAY_KEY_SECRET: 'config-test-secret-not-real',
};

test('PAYMENT_PROVIDER defaults to DEMO but fails closed without explicit enablement', () => {
  const config = getPaymentProviderConfig({ NODE_ENV: 'test' });
  assert.equal(config.provider, PROVIDERS.DEMO);
  assert.equal(config.enabled, false);
  assert.match(config.reason, /DEMO_PAYMENTS_ENABLED=true/);
});

test('Demo Mode is enabled only when DEMO_PAYMENTS_ENABLED=true', () => {
  const config = getPaymentProviderConfig(DEMO_ENV);
  assert.deepEqual(config, {
    provider: 'DEMO',
    enabled: true,
    simulated: true,
    production: false,
    reason: null,
  });
  for (const value of ['false', '1', 'yes', '']) {
    const disabled = getPaymentProviderConfig({ ...DEMO_ENV, DEMO_PAYMENTS_ENABLED: value });
    assert.equal(disabled.enabled, false, `${JSON.stringify(value)} must not enable Demo Mode`);
  }
});

test('Demo Mode is refused in production even when explicitly enabled', () => {
  const config = getPaymentProviderConfig({
    ...DEMO_ENV,
    NODE_ENV: 'production',
    DEMO_PAYMENTS_ENABLED: 'true',
  });
  assert.equal(config.provider, 'DEMO');
  assert.equal(config.enabled, false);
  assert.equal(config.production, true);
  assert.match(config.reason, /production/i);
});

test('an invalid PAYMENT_PROVIDER fails closed with no provider', () => {
  for (const value of ['STRIPE', 'demo-ish', 'RAZORPAY_LIVE']) {
    const config = getPaymentProviderConfig({ NODE_ENV: 'test', PAYMENT_PROVIDER: value });
    assert.equal(config.provider, null);
    assert.equal(config.enabled, false);
    assert.match(config.reason, /DEMO or RAZORPAY/);
  }
});

test('Razorpay requires a Test Mode key id and a non-empty key secret', () => {
  assert.equal(getPaymentProviderConfig(RAZORPAY_ENV).enabled, true);

  const live = getPaymentProviderConfig({
    ...RAZORPAY_ENV,
    RAZORPAY_KEY_ID: 'rzp_live_config_harness',
  });
  assert.equal(live.provider, 'RAZORPAY');
  assert.equal(live.enabled, false);
  assert.match(live.reason, /Test Mode/);

  const missingKey = getPaymentProviderConfig({ ...RAZORPAY_ENV, RAZORPAY_KEY_ID: '' });
  assert.equal(missingKey.enabled, false);

  const missingSecret = getPaymentProviderConfig({ ...RAZORPAY_ENV, RAZORPAY_KEY_SECRET: '' });
  assert.equal(missingSecret.enabled, false);
  assert.match(missingSecret.reason, /RAZORPAY_KEY_SECRET/);

  // Razorpay does not require the Demo flag and Demo does not require any Razorpay key.
  assert.equal(getPaymentProviderConfig({ ...RAZORPAY_ENV, DEMO_PAYMENTS_ENABLED: '' }).enabled, true);
  assert.equal(getPaymentProviderConfig(DEMO_ENV).enabled, true);
});

test('public payment status is safe and never contains key material', () => {
  const secret = 'super-secret-config-value';
  const status = getPublicPaymentStatus({ ...RAZORPAY_ENV, RAZORPAY_KEY_SECRET: secret });
  assert.deepEqual(Object.keys(status).sort(), [
    'enabled',
    'production',
    'provider',
    'reason',
    'simulated',
  ]);
  assert.equal(status.provider, 'RAZORPAY');
  assert.equal(status.simulated, false);
  assert.equal(status.enabled, true);
  const serialized = JSON.stringify(status);
  assert.equal(serialized.includes(secret), false);
  assert.equal(serialized.includes(RAZORPAY_ENV.RAZORPAY_KEY_ID), false);

  const disabled = getPublicPaymentStatus({
    ...RAZORPAY_ENV,
    RAZORPAY_KEY_ID: `rzp_live_${secret}`,
  });
  assert.equal(disabled.enabled, false);
  assert.equal(JSON.stringify(disabled).includes(secret), false);
  assert.equal(JSON.stringify(disabled).includes('rzp_live_'), false);
});

test('provider helpers treat legacy rows without provider as Razorpay', () => {
  assert.equal(paymentProviderOf({}), 'RAZORPAY');
  assert.equal(paymentProviderOf({ provider: 'DEMO' }), 'DEMO');
  assert.equal(paymentProviderOf({ provider: 'RAZORPAY' }), 'RAZORPAY');
  assert.equal(isPaymentProviderActive({}, RAZORPAY_ENV), true);
  assert.equal(isPaymentProviderActive({ provider: 'DEMO' }, RAZORPAY_ENV), false);
  assert.equal(isPaymentProviderActive({ provider: 'DEMO' }, DEMO_ENV), true);
  assert.equal(
    isPaymentProviderActive({ provider: 'DEMO' }, { ...DEMO_ENV, DEMO_PAYMENTS_ENABLED: 'false' }),
    false
  );
});

const basePayment = () => ({
  userId: new mongoose.Types.ObjectId(),
  membershipId: new mongoose.Types.ObjectId(),
  planId: new mongoose.Types.ObjectId(),
  amount: 99900,
  currency: 'INR',
  status: 'Created',
});

test('Payment defaults to Razorpay and requires a Razorpay order id', async () => {
  const doc = new Payment(basePayment());
  assert.equal(doc.provider, 'RAZORPAY');
  assert.equal(doc.simulated, false);
  await assert.rejects(() => doc.validate(), /razorpayOrderId/);
});

test('DEMO Payment validation enforces simulated marker and synthetic ids only', async () => {
  const valid = new Payment({
    ...basePayment(),
    provider: 'DEMO',
    simulated: true,
    demoOrderId: 'demo_order_config_valid',
  });
  await valid.validate();
  assert.equal(valid.razorpayOrderId, undefined);
  assert.equal(valid.razorpayPaymentId, undefined);

  await assert.rejects(
    () => new Payment({ ...basePayment(), provider: 'DEMO', demoOrderId: 'demo_order_x' }).validate(),
    /simulated/
  );
  await assert.rejects(
    () =>
      new Payment({
        ...basePayment(),
        provider: 'DEMO',
        simulated: true,
        demoOrderId: 'order_not_demo',
      }).validate(),
    /demo_order_/
  );
  await assert.rejects(
    () =>
      new Payment({
        ...basePayment(),
        provider: 'DEMO',
        simulated: true,
        demoOrderId: 'demo_order_x',
        razorpayOrderId: 'order_forbidden',
      }).validate(),
    /Razorpay order id/
  );
  await assert.rejects(
    () =>
      new Payment({
        ...basePayment(),
        provider: 'DEMO',
        simulated: true,
        demoOrderId: 'demo_order_x',
        razorpayPaymentId: 'pay_forbidden',
      }).validate(),
    /Razorpay payment id/
  );
  await assert.rejects(
    () =>
      new Payment({
        ...basePayment(),
        provider: 'DEMO',
        simulated: true,
        demoOrderId: 'demo_order_x',
        demoPaymentId: 'pay_wrong_prefix',
      }).validate(),
    /demo_pay_/
  );
});

test('RAZORPAY Payment validation rejects simulated flags and demo ids', async () => {
  await assert.rejects(
    () =>
      new Payment({
        ...basePayment(),
        provider: 'RAZORPAY',
        simulated: true,
        razorpayOrderId: 'order_x',
      }).validate(),
    /simulated/
  );
  await assert.rejects(
    () =>
      new Payment({
        ...basePayment(),
        provider: 'RAZORPAY',
        simulated: false,
        razorpayOrderId: 'order_x',
        demoOrderId: 'demo_order_x',
      }).validate(),
    /demo order id/
  );
  await assert.rejects(
    () =>
      new Payment({
        ...basePayment(),
        provider: 'RAZORPAY',
        simulated: false,
        razorpayOrderId: 'order_x',
        demoPaymentId: 'demo_pay_x',
      }).validate(),
    /demo payment id/
  );
});
