const Membership = require('../models/Membership');
const {
  remainingDays,
  remainingDaysAcross,
  computeMembershipWindow,
} = require('../utils/membershipDates');
const { startCheckout, CheckoutError } = require('../utils/startCheckout');
const {
  pendingExpiresAt,
  expireStalePendingMemberships,
} = require('../utils/pendingPurchase');

// Dates, not status alone, decide what a member is looking at: an early renewal is stored
// Active with a future startDate and must never be presented as the term covering today.
const membershipState = (membership, now = new Date()) => {
  if (membership.status === 'Pending') return 'pending';
  if (membership.status === 'Expired') {
    // Closed unpaid checkouts reuse Expired with null dates (Stage 9.4); they are not terms.
    return membership.startDate && membership.endDate ? 'expired' : 'closed';
  }
  if (!membership.startDate || !membership.endDate) return 'unknown';
  if (membership.startDate > now) return 'scheduled';
  if (membership.endDate > now) return 'current';
  // A stale Active row can be serialized before its lazy-expiry update is visible.
  return 'expired';
};

const serializeMembership = (membership, plan, now = new Date()) => ({
  id: membership._id.toString(),
  status: membership.status,
  state: membershipState(membership, now),
  startDate: membership.startDate,
  endDate: membership.endDate,
  plan: plan
    ? {
        id: plan._id.toString(),
        name: plan.name,
        durationInMonths: plan.durationInMonths,
        price: plan.price,
      }
    : null,
  remainingDays: remainingDays(membership.endDate, now),
  createdAt: membership.createdAt,
  expiresAt: membership.status === 'Pending' ? pendingExpiresAt(membership.createdAt) : null,
});

// Phase 6: activation now lives in utils/paymentConfirmation.confirmPayment, which is the
// single pathway used by POST /api/payments/verify and (from Stage 5) the webhook. This
// seam deliberately only computes the window so there is never a second date rule.
const buildVerifiedWindow = async ({ activeEndDate = null, durationInMonths }) =>
  computeMembershipWindow({ activeEndDate, durationInMonths });

// The legacy Phase 5 route is kept as an alias of the payment-order flow. It therefore
// still records a purchase, but never creates a Pending membership that has no order to pay.
const purchaseMembership = async (req, res, next) => {
  try {
    const { planId } = req.body || {};
    const { membership, plan, order } = await startCheckout({ userId: req.user._id, planId });

    return res.status(201).json({
      success: true,
      message: 'Purchase recorded. Complete the payment to activate this membership.',
      membership: serializeMembership(membership, plan),
      order,
    });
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

// Lazy expiry: an Active term whose endDate has passed becomes Expired, and an unpaid
// checkout past its 30-minute window stops reserving the pending slot.
const expireStale = async (userId, now = new Date()) => {
  await Membership.updateMany(
    { userId, status: 'Active', endDate: { $lte: now } },
    { $set: { status: 'Expired' } }
  );
  await expireStalePendingMemberships({ userId, now });
};

// Early renewal creates adjacent terms (next start === previous end). Only strict overlap is
// invalid stored data, so an adjacent boundary is not flagged.
const termsOverlap = (a, b) =>
  a.startDate.getTime() < b.endDate.getTime() &&
  b.startDate.getTime() < a.endDate.getTime();

// Returns every dated Active term that shares time with another one. This is read-only: an
// invalid overlap is surfaced for the caller rather than silently rewritten or deleted.
const findOverlappingTerms = (terms) => {
  const overlappingIds = new Set();
  for (let i = 0; i < terms.length; i += 1) {
    for (let j = i + 1; j < terms.length; j += 1) {
      if (termsOverlap(terms[i], terms[j])) {
        overlappingIds.add(terms[i]._id.toString());
        overlappingIds.add(terms[j]._id.toString());
      }
    }
  }
  return terms.filter((term) => overlappingIds.has(term._id.toString()));
};

const getMyMembership = async (req, res, next) => {
  try {
    const now = new Date();
    await expireStale(req.user._id, now);

    // One explicit view per state, queried by dates. `membership` stays the backward-compatible
    // primary record for older consumers, but it can never be the future scheduled renewal.
    const [activeTerms, pending, expired] = await Promise.all([
      Membership.find({
        userId: req.user._id,
        status: 'Active',
        startDate: { $ne: null },
        endDate: { $gt: now },
      })
        .sort({ startDate: 1, endDate: -1, _id: 1 })
        .populate('planId'),
      Membership.findOne({ userId: req.user._id, status: 'Pending' })
        .sort({ createdAt: -1 })
        .populate('planId'),
      // Genuine expired terms always have dates; closed unpaid checkouts do not.
      Membership.findOne({
        userId: req.user._id,
        status: 'Expired',
        startDate: { $ne: null },
        endDate: { $ne: null },
      })
        .sort({ endDate: -1 })
        .populate('planId'),
    ]);

    // With valid data there is exactly one current term. If stored data is invalid and several
    // Active terms cover today, select the earliest-starting (then longest) deterministically
    // and expose every overlapping term below, so no current term is hidden by the selection.
    const current = activeTerms.find((term) => term.startDate.getTime() <= now.getTime()) || null;
    const scheduled = activeTerms.filter((term) => term.startDate.getTime() > now.getTime());
    const overlapping = findOverlappingTerms(activeTerms);

    const currentView = current ? serializeMembership(current, current.planId, now) : null;
    const pendingView = pending ? serializeMembership(pending, pending.planId, now) : null;
    const expiredView = expired ? serializeMembership(expired, expired.planId, now) : null;
    const scheduledView = scheduled.map((membership) =>
      serializeMembership(membership, membership.planId, now)
    );
    const overlappingView = overlapping.map((membership) =>
      serializeMembership(membership, membership.planId, now)
    );

    // Distinct paid days from now onward across every Active term: overlapping periods are
    // merged so a shared day is counted once. Pending checkouts are unpaid and excluded.
    const totalRemainingDays = remainingDaysAcross(
      activeTerms.map((term) => ({ startDate: term.startDate, endDate: term.endDate })),
      now
    );

    return res.status(200).json({
      success: true,
      // Backward-compatible primary record: current, else pending, else latest expired term.
      membership: currentView || pendingView || expiredView,
      current: currentView,
      scheduled: scheduledView,
      // Invalid-data visibility: Active terms that overlap another Active term, plus a flag.
      overlapping: overlappingView,
      hasOverlappingMemberships: overlappingView.length > 0,
      pending: pendingView,
      expired: expiredView,
      totalRemainingDays,
    });
  } catch (error) {
    return next(error);
  }
};

const getHistory = async (req, res, next) => {
  try {
    const now = new Date();
    await expireStale(req.user._id, now);

    // Scoped to the authenticated user: no user id is ever read from the request.
    const memberships = await Membership.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .populate('planId');

    return res.status(200).json({
      success: true,
      count: memberships.length,
      memberships: memberships.map((m) => serializeMembership(m, m.planId, now)),
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = { purchaseMembership, getMyMembership, getHistory, buildVerifiedWindow };
