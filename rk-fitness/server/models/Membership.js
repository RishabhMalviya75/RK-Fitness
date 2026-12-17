const mongoose = require('mongoose');

const membershipSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    planId: { type: mongoose.Schema.Types.ObjectId, ref: 'Plan', required: true },
    startDate: { type: Date, default: null },
    endDate: { type: Date, default: null },
    status: {
      type: String,
      enum: ['Pending', 'Active', 'Expired'],
      default: 'Pending',
    },
  },
  { timestamps: true }
);

membershipSchema.pre('validate', function ensureMembershipDates() {
  if (this.status !== 'Pending') {
    if (!this.startDate || !this.endDate) {
      this.invalidate('startDate', 'Active and Expired memberships require startDate and endDate');
      return;
    }
    if (this.endDate <= this.startDate) {
      this.invalidate('endDate', 'endDate must be later than startDate');
      return;
    }
  }
});

membershipSchema.index({ userId: 1, status: 1, endDate: -1 });
membershipSchema.index({ status: 1, endDate: 1 });
// At most one unpaid Pending purchase per user. Paid queued renewals have dates and a
// different status, so they are unaffected. Duplicate inserts surface as error code 11000.
membershipSchema.index(
  { userId: 1 },
  { unique: true, partialFilterExpression: { status: 'Pending' }, name: 'one_pending_per_user' }
);

module.exports = mongoose.model('Membership', membershipSchema);
