const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    membershipId: { type: mongoose.Schema.Types.ObjectId, ref: 'Membership', required: true },
    planId: { type: mongoose.Schema.Types.ObjectId, ref: 'Plan', required: true },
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
