// Server-side payment provider selection. The client can never choose a provider:
// every endpoint reads this configuration from the server environment only.
//
// Simulation-first: PAYMENT_PROVIDER defaults to DEMO. Demo Mode still requires the
// explicit server flag DEMO_PAYMENTS_ENABLED=true and is refused when NODE_ENV is
// "production", so a production deployment cannot accidentally accept simulated money.
// Razorpay is optional and isolated behind PAYMENT_PROVIDER=razorpay with Test Mode keys.
// Nothing here reads secrets into responses or performs network calls.
const PROVIDERS = Object.freeze({
  DEMO: 'DEMO',
  RAZORPAY: 'RAZORPAY',
});

const readText = (env, key) => {
  const value = env && env[key];
  return typeof value === 'string' ? value.trim() : '';
};

const normalizeProvider = (value) => {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toUpperCase();
  return normalized === PROVIDERS.DEMO || normalized === PROVIDERS.RAZORPAY ? normalized : null;
};

// Returns the effective provider state for the current (or supplied) environment.
// `enabled: false` always carries a safe, secret-free reason string for callers/UI.
const getPaymentProviderConfig = (env = process.env) => {
  const rawProvider = env && env.PAYMENT_PROVIDER;
  const provider =
    rawProvider === undefined || rawProvider === null || String(rawProvider).trim() === ''
      ? PROVIDERS.DEMO
      : normalizeProvider(rawProvider);
  const production = readText(env, 'NODE_ENV').toLowerCase() === 'production';

  if (!provider) {
    return {
      provider: null,
      enabled: false,
      simulated: false,
      production,
      reason: 'PAYMENT_PROVIDER must be DEMO or RAZORPAY',
    };
  }

  if (provider === PROVIDERS.DEMO) {
    if (production) {
      return {
        provider,
        enabled: false,
        simulated: true,
        production,
        reason: 'Demo Mode is disabled when NODE_ENV=production',
      };
    }
    const explicitlyEnabled = readText(env, 'DEMO_PAYMENTS_ENABLED').toLowerCase() === 'true';
    if (!explicitlyEnabled) {
      return {
        provider,
        enabled: false,
        simulated: true,
        production,
        reason: 'Demo Mode requires DEMO_PAYMENTS_ENABLED=true on the server',
      };
    }
    return { provider, enabled: true, simulated: true, production, reason: null };
  }

  // Razorpay is optional and Test Mode only. Read the environment directly so Demo
  // Mode works even when no Razorpay key or secret exists.
  const keyId = readText(env, 'RAZORPAY_KEY_ID');
  const keySecret = readText(env, 'RAZORPAY_KEY_SECRET');
  if (!keyId.startsWith('rzp_test_')) {
    return {
      provider,
      enabled: false,
      simulated: false,
      production,
      reason: 'Razorpay Test Mode requires a Test Mode key (rzp_test_...)',
    };
  }
  if (!keySecret) {
    return {
      provider,
      enabled: false,
      simulated: false,
      production,
      reason: 'Razorpay is not configured: RAZORPAY_KEY_SECRET is missing',
    };
  }
  return { provider, enabled: true, simulated: false, production, reason: null };
};

// Safe, non-secret summary for health/documentation UI.
const getPublicPaymentStatus = (env = process.env) => {
  const config = getPaymentProviderConfig(env);
  return {
    provider: config.provider,
    enabled: config.enabled,
    simulated: config.simulated,
    production: config.production,
    reason: config.reason,
  };
};

// A payment row may only use the provider that is currently selected and enabled.
// Legacy rows without a stored provider are Razorpay rows.
const paymentProviderOf = (payment) => {
  if (!payment) return null;
  if (payment.provider === 'DEMO' || payment.provider === 'RAZORPAY') return payment.provider;
  return 'RAZORPAY';
};

const isPaymentProviderActive = (payment, env = process.env) => {
  const config = getPaymentProviderConfig(env);
  return Boolean(config.enabled && config.provider === paymentProviderOf(payment));
};

module.exports = {
  PROVIDERS,
  getPaymentProviderConfig,
  getPublicPaymentStatus,
  paymentProviderOf,
  isPaymentProviderActive,
};
