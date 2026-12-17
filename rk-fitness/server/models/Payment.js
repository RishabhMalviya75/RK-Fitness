const mongoose = require('mongoose');
const { DEMO_ORDER_PREFIX, DEMO_PAYMENT_PREFIX } = require('../utils/demoPaymentIds');

// Immutable purchase-time facts. The live Plan may be edited or deleted later, so payment
// confirmation and purchase history must read these values instead. Optional for legacy
// payments created before the snapshot existed (see paymentConfirmation.js for fallback).
const planSnapshotSchema = new mongoose.Schema(
  {
    planId: { type: mongoose.Schema.Types.ObjectId, ref: 'Plan', required: true },
    name: { type: String, required: true, trim: true },
    durationInMonths: { type: Number, required: true, min: 1 },
    amount: { type: Number, required: true, min: 1 },
  },
  { _id: false }
);

const paymentSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    membershipId: { type: mongoose.Schema.Types.ObjectId, ref: 'Membership', required: true },
    planId: { type: mongoose.Schema.Types.ObjectId, ref: 'Plan', required: true },
    planSnapshot: { type: planSnapshotSchema, default: undefined },
    // Legacy rows created before providers existed are Razorpay rows; explicit values are
    // always written by the provider flows.
    provider: {
      type: String,
      enum: ['RAZORPAY', 'DEMO'],
      default: 'RAZORPAY',
    },
    // Explicit simulation marker, persisted so every read path can distinguish Demo Mode
    // records from Razorpay records without guessing from IDs.
    simulated: { type: Boolean, default: false },
    // Razorpay identifiers live only on Razorpay rows. Demo rows use the synthetic
    // demo* fields below and never carry a Razorpay-shaped id.
    razorpayOrderId: { type: String, default: undefined },
    razorpayPaymentId: { type: String, default: undefined },
    demoOrderId: { type: String, default: undefined },
    demoPaymentId: { type: String, default: undefined },
    confirmedVia: {
      type: String,
      enum: ['verify', 'webhook', 'demo'],
      default: undefined,
    },
    amount: { type: Number, required: true, min: [0, 'Amount cannot be negative'] },
    currency: { type: String, default: 'INR', enum: ['INR'] },
    status: {
      type: String,
      enum: ['Created', 'Pending', 'Captured', 'Failed', 'Refunded'],
      default: 'Created',
    },
  },
  { timestamps: true }
);

// Keep provider identities isolated and auditable: a DEMO row cannot carry Razorpay ids,
// and a Razorpay row cannot masquerade as simulated or carry demo ids.
paymentSchema.pre('validate', function validateProviderShape() {
  const provider = this.provider || 'RAZORPAY';
  if (provider === 'DEMO') {
    if (this.simulated !== true) {
      this.invalidate('simulated', 'DEMO payments must be marked simulated');
    }
    if (typeof this.demoOrderId !== 'string' || !this.demoOrderId.startsWith(DEMO_ORDER_PREFIX)) {
      this.invalidate('demoOrderId', 'A DEMO payment requires a synthetic demo_order_ id');
    }
    if (this.razorpayOrderId) {
      this.invalidate('razorpayOrderId', 'A DEMO payment cannot carry a Razorpay order id');
    }
    if (this.razorpayPaymentId) {
      this.invalidate('razorpayPaymentId', 'A DEMO payment cannot carry a Razorpay payment id');
    }
    if (
      this.demoPaymentId !== undefined &&
      this.demoPaymentId !== null &&
      (typeof this.demoPaymentId !== 'string' || !this.demoPaymentId.startsWith(DEMO_PAYMENT_PREFIX))
    ) {
      this.invalidate('demoPaymentId', 'A DEMO payment id must start with demo_pay_');
    }
    return;
  }

  if (provider === 'RAZORPAY') {
    if (this.simulated === true) {
      this.invalidate('simulated', 'Razorpay payments cannot be marked simulated');
    }
    if (typeof this.razorpayOrderId !== 'string' || this.razorpayOrderId.trim() === '') {
      this.invalidate('razorpayOrderId', 'A Razorpay payment requires a razorpayOrderId');
    }
    if (this.demoOrderId) {
      this.invalidate('demoOrderId', 'A Razorpay payment cannot carry a demo order id');
    }
    if (this.demoPaymentId) {
      this.invalidate('demoPaymentId', 'A Razorpay payment cannot carry a demo payment id');
    }
  }
});

// Partial unique indexes allow multiple DEMO rows (which have no Razorpay ids) while
// keeping Razorpay order/payment ids unique. Legacy names are migrated in
// config/paymentIndexes.js without deleting payment records.
paymentSchema.index(
  { razorpayOrderId: 1 },
  {
    unique: true,
    partialFilterExpression: { razorpayOrderId: { $type: 'string' } },
    name: 'razorpayOrderId_partial_unique',
  }
);
paymentSchema.index(
  { razorpayPaymentId: 1 },
  { unique: true, partialFilterExpression: { razorpayPaymentId: { $type: 'string' } } }
);
paymentSchema.index(
  { demoOrderId: 1 },
  {
    unique: true,
    partialFilterExpression: { demoOrderId: { $type: 'string' } },
    name: 'demoOrderId_partial_unique',
  }
);
paymentSchema.index(
  { demoPaymentId: 1 },
  {
    unique: true,
    partialFilterExpression: { demoPaymentId: { $type: 'string' } },
    name: 'demoPaymentId_partial_unique',
  }
);
paymentSchema.index({ userId: 1, createdAt: -1 });
paymentSchema.index({ status: 1, createdAt: -1 });
paymentSchema.index({ provider: 1, status: 1 });

module.exports = mongoose.model('Payment', paymentSchema);
