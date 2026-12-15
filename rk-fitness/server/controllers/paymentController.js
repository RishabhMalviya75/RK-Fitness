const mongoose = require('mongoose');
const Membership = require('../models/Membership');
const Payment = require('../models/Payment');
const razorpay = require('../config/razorpay');
const { verifyCheckoutSignature } = require('../utils/verifySignature');
const { confirmPayment, ConfirmationError } = require('../utils/paymentConfirmation');
const { startCheckout, CheckoutError } = require('../utils/startCheckout');
const {
  PENDING_PURCHASE_TTL_MS,
  pendingExpiresAt,
  isClosedPendingMembership,
  expireStalePendingMemberships,
  closePendingMembership,
} = require('../utils/pendingPurchase');

// History is capped, not paginated (Stage 7.1 scope).
const HISTORY_LIMIT = 50;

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

// Purchase history describes what was bought, not what the Plan looks like today. New
// payments carry a snapshot; legacy payments have none and fall back to the populated Plan.
const serializePurchasePlan = (payment) => {
  const snapshot = payment && payment.planSnapshot;
  if (snapshot && snapshot.name && Number.isInteger(snapshot.durationInMonths)) {
    return {
      id: snapshot.planId ? snapshot.planId.toString() : null,
      name: snapshot.name,
      durationInMonths: snapshot.durationInMonths,
    };
  }
  return serializePlan(payment && payment.planId);
};

const serializePayment = (payment) => ({
  id: payment._id.toString(),
  amount: payment.amount,
  currency: payment.currency,
  status: payment.status,
  createdAt: payment.createdAt,
  plan: serializePurchasePlan(payment),
  membershipId: payment.membershipId ? payment.membershipId.toString() : null,
  // The Razorpay payment id is the member-facing reference; order ids stay internal.
  reference: payment.razorpayPaymentId || null,
});

const serializePendingMembership = (membership) => ({
  id: membership._id.toString(),
  status: membership.status,
  startDate: membership.startDate,
  endDate: membership.endDate,
  createdAt: membership.createdAt,
  expiresAt: membership.status === 'Pending' ? pendingExpiresAt(membership.createdAt) : null,
});

const serializePendingCheckout = ({ membership, payment, plan }) => {
  // The snapshot keeps a resumable checkout accurate even if its Plan was edited or deleted.
  const planDetails = serializePurchasePlan(payment) || serializePlan(plan);
  return {
    membershipId: membership._id.toString(),
    status: membership.status,
    createdAt: membership.createdAt,
    expiresAt: pendingExpiresAt(membership.createdAt),
    plan: planDetails,
    paymentStatus: payment ? payment.status : null,
    canResume: Boolean(payment) && ['Created', 'Pending'].includes(payment.status),
    order:
      payment && ['Created', 'Pending'].includes(payment.status)
        ? {
            id: payment.razorpayOrderId,
            amount: payment.amount,
            currency: payment.currency,
            keyId: razorpay.getKeyId(),
            planName: planDetails ? planDetails.name : 'Membership',
            membershipId: membership._id.toString(),
          }
        : null,
  };
};

const createOrder = async (req, res, next) => {
  try {
    const { planId } = req.body || {};
    const { order } = await startCheckout({ userId: req.user._id, planId });
    return res.status(201).json({ success: true, order });
  } catch (error) {
    if (error instanceof CheckoutError) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
        ...(error.membershipId ? { membershipId: error.membershipId } : {}),
      });
    }
    return next(error);
  }
};

// GET /api/payments/pending — the resume view for the caller's own unpaid checkout.
// Expiry is applied before the lookup, so a stale checkout is reported as gone and no
// longer blocks a new purchase. The Payment row is left untouched.
const getPendingCheckout = async (req, res, next) => {
  try {
    const expired = await expireStalePendingMemberships({ userId: req.user._id });
    const membership = await Membership.findOne({ userId: req.user._id, status: 'Pending' })
      .sort({ createdAt: -1 })
      .populate('planId');

    if (!membership) {
      return res.status(200).json({
        success: true,
        pending: null,
        ...(expired.modifiedCount > 0 ? { expired: true } : {}),
      });
    }

    const payment = await Payment.findOne({ membershipId: membership._id }).sort({ createdAt: -1 });

    // Old Phase 5 rows (and any row whose Payment never got written) cannot be paid for.
    // Close them so they never keep reserving the single pending slot.
    if (!payment || payment.status === 'Failed') {
      await closePendingMembership(membership._id);
      return res.status(200).json({ success: true, pending: null, closed: true });
    }

    return res.status(200).json({
      success: true,
      pending: serializePendingCheckout({ membership, payment, plan: membership.planId }),
    });
  } catch (error) {
    return next(error);
  }
};

// POST /api/payments/cancel — owner-only cancellation of an unpaid checkout. A captured
// payment (or a membership that already activated) is never touched. The Payment row is
// preserved: cancellation closes the checkout intent, it does not rewrite payment history.
const cancelPendingCheckout = async (req, res, next) => {
  try {
    const { membershipId } = req.body || {};
    if (membershipId && !mongoose.Types.ObjectId.isValid(membershipId)) {
      return res.status(400).json({ success: false, message: 'Invalid membership id' });
    }

    // Expiry wins over cancellation: after 30 minutes the checkout is no longer cancellable.
    const expired = await expireStalePendingMemberships({
      userId: req.user._id,
      ...(membershipId ? { membershipId } : {}),
    });

    const membership = membershipId
      ? await Membership.findOne({ _id: membershipId, userId: req.user._id })
      : await Membership.findOne({ userId: req.user._id, status: 'Pending' }).sort({ createdAt: -1 });

    if (expired.modifiedCount > 0) {
      return res.status(410).json({
        success: false,
        code: 'PENDING_PURCHASE_EXPIRED',
        message:
          'This pending checkout expired after 30 minutes. If a payment was completed, it will still be confirmed automatically.',
        ...(membership ? { membership: serializePendingMembership(membership) } : {}),
      });
    }

    if (!membership) {
      return res.status(404).json({
        success: false,
        code: 'PENDING_PURCHASE_NOT_FOUND',
        message: 'No pending purchase was found for this account.',
      });
    }

    if (isClosedPendingMembership(membership)) {
      return res.status(200).json({
        success: true,
        cancelled: false,
        alreadyClosed: true,
        message: 'This pending checkout is already closed.',
        membership: serializePendingMembership(membership),
      });
    }

    if (membership.status === 'Active') {
      return res.status(409).json({
        success: false,
        code: 'PAYMENT_ALREADY_CAPTURED',
        message: 'This purchase has already been paid and cannot be cancelled.',
      });
    }

    if (membership.status !== 'Pending') {
      return res.status(409).json({
        success: false,
        code: 'PURCHASE_NOT_PENDING',
        message: 'Only an unpaid pending purchase can be cancelled.',
      });
    }

    // A captured payment must never be cancelled, even if activation has not finished.
    const captured = await Payment.findOne({ membershipId: membership._id, status: 'Captured' });
    if (captured) {
      return res.status(409).json({
        success: false,
        code: 'PAYMENT_ALREADY_CAPTURED',
        message: 'This payment has already been captured and cannot be cancelled.',
      });
    }

    // One conditional update: the row must still be the same unpaid, unexpired Pending row.
    const closed = await Membership.findOneAndUpdate(
      {
        _id: membership._id,
        userId: req.user._id,
        status: 'Pending',
        startDate: null,
        endDate: null,
        createdAt: { $gt: new Date(Date.now() - PENDING_PURCHASE_TTL_MS) },
      },
      { $set: { status: 'Expired' } },
      { new: true }
    );

    if (!closed) {
      const current = await Membership.findById(membership._id);
      if (isClosedPendingMembership(current)) {
        return res.status(200).json({
          success: true,
          cancelled: false,
          alreadyClosed: true,
          message: 'This pending checkout is already closed.',
          membership: serializePendingMembership(current),
        });
      }
      if (current && current.status === 'Active') {
        return res.status(409).json({
          success: false,
          code: 'PAYMENT_ALREADY_CAPTURED',
          message: 'This purchase has already been paid and cannot be cancelled.',
        });
      }
      // The row crossed the 30-minute boundary between the read and the update.
      await expireStalePendingMemberships({ membershipId: membership._id });
      return res.status(410).json({
        success: false,
        code: 'PENDING_PURCHASE_EXPIRED',
        message:
          'This pending checkout expired after 30 minutes. If a payment was completed, it will still be confirmed automatically.',
      });
    }

    return res.status(200).json({
      success: true,
      cancelled: true,
      message: 'Pending checkout cancelled.',
      membership: serializePendingMembership(closed),
    });
  } catch (error) {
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

    // 3. Close a stale checkout server-side. If the gateway really captured this payment,
    //    confirmPayment revives the closed row: capture always wins over expiry.
    await expireStalePendingMemberships({ userId: req.user._id });

    // 4. Ownership, consistency, idempotency and activation all live in one shared function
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

module.exports = {
  createOrder,
  verifyPayment,
  getMyPayments,
  getPendingCheckout,
  cancelPendingCheckout,
};
