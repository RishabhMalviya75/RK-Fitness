// Unpaid checkout policy (Phase 9, Stage 9.4).
//
// A Pending membership is a checkout intent, not a purchase. It stays resumable for 30
// minutes from the server's own createdAt timestamp, then it no longer reserves the user's
// single pending slot. Closing it uses the existing `Expired` status; a closed Pending row
// is distinguished from a real expired membership by having no start/end dates. The Payment
// audit row is never deleted or rewritten by expiry.
const Membership = require('../models/Membership');

const PENDING_PURCHASE_TTL_MS = 30 * 60 * 1000;

const pendingExpiresAt = (createdAt) => {
  if (!createdAt) return null;
  const created = new Date(createdAt);
  if (Number.isNaN(created.getTime())) return null;
  return new Date(created.getTime() + PENDING_PURCHASE_TTL_MS);
};

const isClosedPendingMembership = (membership) =>
  Boolean(membership) &&
  membership.status === 'Expired' &&
  !membership.startDate &&
  !membership.endDate;

// Returns the update result so callers can tell whether something was closed. At least one
// scope is required: expiry must never turn into an unscoped updateMany.
const expireStalePendingMemberships = async ({ userId, membershipId, now = new Date() } = {}) => {
  if (!userId && !membershipId) {
    throw new Error('Expiring pending purchases requires a user or membership id');
  }

  const filter = {
    status: 'Pending',
    createdAt: { $lte: new Date(now.getTime() - PENDING_PURCHASE_TTL_MS) },
  };
  if (userId) filter.userId = userId;
  if (membershipId) filter._id = membershipId;

  return Membership.updateMany(filter, { $set: { status: 'Expired' } });
};

// Closes one unpaid checkout without touching any Payment row. The no-dates guard keeps a
// genuine expired membership (which always has dates) out of this path.
const closePendingMembership = async (membershipId) => {
  if (!membershipId) return { modifiedCount: 0 };
  return Membership.updateOne(
    { _id: membershipId, status: 'Pending', startDate: null, endDate: null },
    { $set: { status: 'Expired' } }
  );
};

module.exports = {
  PENDING_PURCHASE_TTL_MS,
  pendingExpiresAt,
  isClosedPendingMembership,
  expireStalePendingMemberships,
  closePendingMembership,
};
