// Shared checkout start used by both the current payment API and the legacy purchase route.
// It is the only path that creates a Pending membership plus its provider order and Payment
// row, so the legacy endpoint can never leave a Pending membership with no payment flow.
// The provider is selected only on the server (config/payments.js); request bodies never
// choose it. DEMO creates purely synthetic records and never contacts Razorpay.
const mongoose = require('mongoose');
const Membership = require('../models/Membership');
const Payment = require('../models/Payment');
const Plan = require('../models/Plan');
const razorpay = require('../config/razorpay');
const { getPaymentProviderConfig, PROVIDERS } = require('../config/payments');
const { newDemoOrderId } = require('./demoPaymentIds');
const {
  expireStalePendingMemberships,
  closePendingMembership,
} = require('./pendingPurchase');

const DUPLICATE_KEY = 11000;

class CheckoutError extends Error {
  constructor(status, message, details = {}) {
    super(message);
    this.name = 'CheckoutError';
    this.status = status;
    Object.assign(this, details);
  }
}

// Razorpay orders carry a merchant-chosen receipt (max 40 chars).
const buildReceipt = (membershipId) => `mbr_${membershipId.toString().slice(-16)}`;

const serializeRazorpayOrder = ({ order, membership, plan }) => ({
  id: order.id,
  amount: order.amount,
  currency: order.currency,
  keyId: razorpay.getKeyId(),
  planName: plan.name,
  membershipId: membership._id.toString(),
  provider: PROVIDERS.RAZORPAY,
  simulated: false,
});

const serializeDemoOrder = ({ orderId, amount, membership, plan }) => ({
  id: orderId,
  amount,
  currency: 'INR',
  planName: plan.name,
  membershipId: membership._id.toString(),
  provider: PROVIDERS.DEMO,
  simulated: true,
});

const disabledMessage = (config) => {
  if (!config.provider) {
    return 'Payments are disabled: the server payment provider configuration is invalid';
  }
  if (config.provider === PROVIDERS.DEMO) {
    return 'Payments are disabled: Demo Mode is not enabled on this server';
  }
  return 'Payments are disabled: Razorpay is not configured in Test Mode';
};

const NETWORK_ERROR_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EPIPE',
]);

const TIMEOUT_ERROR_CODES = new Set(['ETIMEDOUT', 'ESOCKETTIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'ABORT_ERR']);

const classifyRazorpayError = ({ statusCode, code, description }) => {
  if (TIMEOUT_ERROR_CODES.has(code)) return 'timeout';
  if (NETWORK_ERROR_CODES.has(code)) return 'network';
  if (statusCode === 401 || code === 'AUTHENTICATION_ERROR') return 'authentication';
  if (statusCode === 403 || (typeof description === 'string' && /access denied/i.test(description))) {
    return 'access_denied';
  }
  if (statusCode === 429 || code === 'RATE_LIMIT_ERROR') return 'rate_limit';
  if (statusCode === 400 || statusCode === 422 || code === 'BAD_REQUEST_ERROR') return 'validation';
  if (typeof statusCode === 'number' && statusCode >= 500) return 'gateway_error';
  if (code === 'SERVER_ERROR' || code === 'GATEWAY_ERROR') return 'gateway_error';
  return 'unknown';
};

// Extracts only allowlisted, sanitized diagnostic fields from a Razorpay SDK / HTTP / network
// error. Never includes SDK error.message, request options, headers, key id, or key secret.
const normalizeRazorpayError = (error) => {
  const gateway = (error && error.error) || {};
  const text = (value) => (typeof value === 'string' ? value.slice(0, 300) : undefined);

  let statusCode;
  for (const candidate of [error && error.statusCode, error && error.status, error && error.response && error.response.status]) {
    if (Number.isInteger(candidate) && candidate >= 100 && candidate <= 599) {
      statusCode = candidate;
      break;
    }
  }

  const code =
    text(gateway.code) ||
    text(error && error.code) ||
    text(error && error.cause && error.cause.code) ||
    'gateway error';
  const description = text(gateway.description);
  const reason = text(gateway.reason);
  const field = text(gateway.field);
  const category = classifyRazorpayError({ statusCode, code, description });

  return { statusCode, category, code, description, reason, field };
};

const startCheckout = async ({ userId, planId }) => {
  if (!planId || !mongoose.Types.ObjectId.isValid(planId)) {
    throw new CheckoutError(400, 'A valid plan id is required');
  }

  // Price and currency always come from the database, never from the request body.
  const plan = await Plan.findOne({ _id: planId, isActive: true });
  if (!plan) throw new CheckoutError(404, 'Plan not found or inactive');

  // Expiry is enforced here, server-side, before the pending slot is consulted.
  await expireStalePendingMemberships({ userId });

  // A user may hold only one unpaid purchase at a time (one_pending_per_user).
  const existingPending = await Membership.findOne({ userId, status: 'Pending' });
  if (existingPending) {
    const existingPayment = await Payment.findOne({ membershipId: existingPending._id }).sort({
      createdAt: -1,
    });
    // Rows from the pre-checkout legacy flow (or a half-written checkout) have no payable
    // order. Close them so they do not keep blocking a new purchase for 30 minutes.
    if (!existingPayment || existingPayment.status === 'Failed') {
      await closePendingMembership(existingPending._id);
    } else {
      throw new CheckoutError(
        409,
        'You already have a pending purchase. Resume or cancel it before buying again.',
        { membershipId: existingPending._id.toString() }
      );
    }
  }

  let amount;
  try {
    amount = razorpay.toMinorUnits(plan.price);
  } catch (error) {
    throw new CheckoutError(400, 'Plan price is not a valid amount');
  }
  if (amount <= 0) throw new CheckoutError(400, 'Plan price must be greater than zero');

  // Server-side provider configuration is checked before any membership or provider write.
  const config = getPaymentProviderConfig();
  if (!config.enabled) {
    throw new CheckoutError(503, disabledMessage(config));
  }

  let membership;
  try {
    // Stage 5 activates this row on a verified payment; dates stay null while Pending.
    membership = await Membership.create({
      userId,
      planId: plan._id,
      status: 'Pending',
      startDate: null,
      endDate: null,
    });
  } catch (error) {
    if (error && error.code === DUPLICATE_KEY) {
      throw new CheckoutError(409, 'You already have a pending purchase for this account');
    }
    throw error;
  }

  const planSnapshot = {
    planId: plan._id,
    name: plan.name,
    durationInMonths: plan.durationInMonths,
    amount,
  };

  if (config.provider === PROVIDERS.DEMO) {
    // Synthetic order id from the server. No Razorpay id/signature/keyId is created or faked.
    const demoOrderId = newDemoOrderId();
    try {
      await Payment.create({
        userId,
        membershipId: membership._id,
        planId: plan._id,
        planSnapshot,
        provider: PROVIDERS.DEMO,
        simulated: true,
        demoOrderId,
        amount,
        currency: 'INR',
        status: 'Created',
      });
    } catch (error) {
      await Membership.deleteOne({ _id: membership._id, status: 'Pending' });
      if (error && error.code === DUPLICATE_KEY) {
        throw new CheckoutError(409, 'This Demo order has already been recorded. Please retry.');
      }
      throw error;
    }

    return {
      membership,
      plan,
      order: serializeDemoOrder({ orderId: demoOrderId, amount, membership, plan }),
    };
  }

  // Razorpay Test Mode path (PAYMENT_PROVIDER=razorpay). Config already proved the key is
  // a Test Mode key and a key secret exists, so live keys never reach the gateway here.
  let order;
  try {
    order = await razorpay.getClient().orders.create({
      amount,
      currency: razorpay.DEFAULT_CURRENCY,
      receipt: buildReceipt(membership._id),
      notes: {
        membershipId: membership._id.toString(),
        userId: userId.toString(),
        planId: plan._id.toString(),
      },
    });
  } catch (error) {
    // Do not leave an orphan Pending row behind when no order exists to pay for it.
    await Membership.deleteOne({ _id: membership._id, status: 'Pending' });
    console.error('[payments/create-order] Razorpay order failed:', normalizeRazorpayError(error));
    throw new CheckoutError(502, 'The payment gateway rejected the order. Please try again.');
  }

  try {
    await Payment.create({
      userId,
      membershipId: membership._id,
      planId: plan._id,
      // Snapshot the exact plan this order was priced from. Later admin edits must not change
      // what this customer bought, and a later Plan deletion must not block activation.
      planSnapshot,
      provider: PROVIDERS.RAZORPAY,
      simulated: false,
      razorpayOrderId: order.id,
      amount,
      currency: razorpay.DEFAULT_CURRENCY,
      status: 'Created',
    });
  } catch (error) {
    // No payment can be made for this membership without a Payment row, so release the slot.
    await Membership.deleteOne({ _id: membership._id, status: 'Pending' });
    if (error && error.code === DUPLICATE_KEY) {
      throw new CheckoutError(409, 'This order has already been recorded. Please retry the purchase.');
    }
    throw error;
  }

  return {
    membership,
    plan,
    order: serializeRazorpayOrder({ order, membership, plan }),
  };
};

module.exports = { startCheckout, CheckoutError, normalizeRazorpayError };
