const mongoose = require('mongoose');
const Membership = require('../models/Membership');
const Payment = require('../models/Payment');
const Plan = require('../models/Plan');
const razorpay = require('../config/razorpay');
const { verifyCheckoutSignature } = require('../utils/verifySignature');
const { confirmPayment, ConfirmationError } = require('../utils/paymentConfirmation');

const DUPLICATE_KEY = 11000;

// History is capped, not paginated (Stage 7.1 scope).
const HISTORY_LIMIT = 50;

// Razorpay orders carry a merchant-chosen receipt (max 40 chars).
const buildReceipt = (membershipId) => `mbr_${membershipId.toString().slice(-16)}`;

// Explicit allowlist: member-facing history must never leak the raw Mongoose document.
// Payment.amount is stored in the smallest currency unit (paise for INR): createOrder
// converts plan.price with razorpay.toMinorUnits, and paymentConfirmation compares the
// gateway's paise amount against it exactly. History returns the stored value unchanged
// and never converts between rupees and paise.
const serializePlan = (plan) => {
  if (!plan || !plan._id) return null;
  return {
    id: plan._id.toString(),
    name: plan.name,
    durationInMonths: plan.durationInMonths,
  };
};

const serializePayment = (payment) => ({
  id: payment._id.toString(),
  amount: payment.amount,
  currency: payment.currency,
  status: payment.status,
  createdAt: payment.createdAt,
  plan: serializePlan(payment.planId),
  membershipId: payment.membershipId ? payment.membershipId.toString() : null,
  // The Razorpay payment id is the member-facing reference; order ids stay internal.
  reference: payment.razorpayPaymentId || null,
});

const createOrder = async (req, res, next) => {
  try {
    const { planId } = req.body || {};
    if (!planId || !mongoose.Types.ObjectId.isValid(planId)) {
      return res.status(400).json({ success: false, message: 'A valid plan id is required' });
    }

    // Price and currency always come from the database, never from the request body.
    const plan = await Plan.findOne({ _id: planId, isActive: true });
    if (!plan) return res.status(404).json({ success: false, message: 'Plan not found or inactive' });

    // A user may hold only one unpaid purchase at a time (one_pending_per_user).
    const existingPending = await Membership.findOne({ userId: req.user._id, status: 'Pending' });
    if (existingPending) {
      return res.status(409).json({
        success: false,
        message: 'You already have a pending purchase. Complete or cancel it before buying again.',
        membershipId: existingPending._id.toString(),
      });
    }

    let amount;
    try {
      amount = razorpay.toMinorUnits(plan.price);
    } catch (error) {
      return res.status(400).json({ success: false, message: 'Plan price is not a valid amount' });
    }
    if (amount <= 0) {
      return res.status(400).json({ success: false, message: 'Plan price must be greater than zero' });
    }

    // Refuse before any network call: live keys must never reach a payment gateway here.
    if (!razorpay.isTestMode()) {
      return res.status(503).json({
        success: false,
        message: 'Payments are disabled: Razorpay is not configured in Test Mode',
      });
    }

    // Stage 5 will activate this row on a verified payment; dates stay null while Pending.
    const membership = await Membership.create({
      userId: req.user._id,
      planId: plan._id,
      status: 'Pending',
      startDate: null,
      endDate: null,
    });

    let order;
    try {
      order = await razorpay.getClient().orders.create({
        amount,
        currency: razorpay.DEFAULT_CURRENCY,
        receipt: buildReceipt(membership._id),
        notes: {
          membershipId: membership._id.toString(),
          userId: req.user._id.toString(),
          planId: plan._id.toString(),
        },
      });
    } catch (error) {
      // Do not leave an orphan Pending row behind when no order exists to pay for it.
      await Membership.deleteOne({ _id: membership._id, status: 'Pending' });
      // The SDK wraps Razorpay's own reply in err.error; log and surface it so the exact
      // rejection reason (e.g. a bad key secret) is never swallowed.
      console.error('[payments/create-order] Razorpay order failed:', error?.error || error);
      return res.status(502).json({
        success: false,
        message: 'The payment gateway rejected the order. Please try again.',
        description: error?.error?.description,
        code: error?.error?.code,
      });
    }

    try {
      await Payment.create({
        userId: req.user._id,
        membershipId: membership._id,
        planId: plan._id,
        razorpayOrderId: order.id,
        amount,
        currency: razorpay.DEFAULT_CURRENCY,
        status: 'Created',
      });
    } catch (error) {
      if (error && error.code === DUPLICATE_KEY) {
        return res.status(409).json({
          success: false,
          message: 'This order has already been recorded. Please retry the purchase.',
        });
      }
      return next(error);
    }

    return res.status(201).json({
      success: true,
      order: {
        id: order.id,
        amount: order.amount,
        currency: order.currency,
        keyId: razorpay.getKeyId(),
        planName: plan.name,
        membershipId: membership._id.toString(),
      },
    });
  } catch (error) {
    if (error && error.code === DUPLICATE_KEY) {
      return res.status(409).json({
        success: false,
        message: 'You already have a pending purchase for this account',
      });
    }
    return next(error);
  }
};

// POST /api/payments/verify — the server, not the browser, decides whether a payment
// happened. The checkout callback is only a hint that drives this request.
const verifyPayment = async (req, res, next) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({
        success: false,
        message: 'razorpay_order_id, razorpay_payment_id and razorpay_signature are required',
      });
    }

    // 1. The signature proves Razorpay issued this pair for our order.
    const signatureValid = verifyCheckoutSignature({
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature,
    });
    if (!signatureValid) {
      return res.status(400).json({ success: false, message: 'Payment signature verification failed' });
    }

    // 2. Ask Razorpay what actually happened: amount, currency, order and capture state.
    //    A valid signature alone does not prove the money was captured.
    let gatewayPayment;
    try {
      gatewayPayment = await razorpay.getClient().payments.fetch(razorpay_payment_id);
    } catch (error) {
      return res.status(502).json({
        success: false,
        message: 'Could not confirm the payment with the gateway. Please try again shortly.',
      });
    }

    // 3. Ownership, consistency, idempotency and activation all live in one shared function
    //    so Stage 5's webhook behaves identically.
    const { payment, membership, activated } = await confirmPayment({
      userId: req.user._id,
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      gatewayPayment,
      provenance: 'verify',
    });

    return res.status(200).json({
      success: true,
      message: activated
        ? 'Payment verified. Your membership is now active.'
        : 'This payment was already verified. Your membership is unchanged.',
      activated,
      payment: {
        id: payment._id.toString(),
        status: payment.status,
        razorpayPaymentId: payment.razorpayPaymentId,
        amount: payment.amount,
        currency: payment.currency,
      },
      membership: membership
        ? {
            id: membership._id.toString(),
            status: membership.status,
            startDate: membership.startDate,
            endDate: membership.endDate,
          }
        : null,
    });
  } catch (error) {
    if (error instanceof ConfirmationError) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    return next(error);
  }
};

// GET /api/payments/history — read-only, scoped to the authenticated user.
const getMyPayments = async (req, res, next) => {
  try {
    // Ownership comes only from the verified JWT's user; query/body ids are never read.
    const payments = await Payment.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(HISTORY_LIMIT)
      .populate('planId', 'name durationInMonths');

    return res.status(200).json({
      success: true,
      count: payments.length,
      payments: payments.map(serializePayment),
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = { createOrder, verifyPayment, getMyPayments };
