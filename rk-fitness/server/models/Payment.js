const mongoose = require('mongoose');

// Immutable purchase-time facts. The live Plan may be edited or deleted later, so payment
// confirmation and purchase history must read these values instead. Optional for legacy
// payments created before the snapshot existed (see paymentConfirmation.js for the fallback).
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
    razorpayOrderId: { type: String, required: true },
    razorpayPaymentId: { type: String, default: undefined },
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

paymentSchema.index({ razorpayOrderId: 1 }, { unique: true });
// Partial index keeps duplicate-callback protection without null-key collisions.
paymentSchema.index(
  { razorpayPaymentId: 1 },
  { unique: true, partialFilterExpression: { razorpayPaymentId: { $type: 'string' } } }
);
paymentSchema.index({ userId: 1, createdAt: -1 });
paymentSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('Payment', paymentSchema);
