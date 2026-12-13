const mongoose = require('mongoose');
const Membership = require('../models/Membership');
const Plan = require('../models/Plan');
const { remainingDays, computeMembershipWindow } = require('../utils/membershipDates');

const DUPLICATE_KEY = 11000;

const serializeMembership = (membership, plan) => ({
  id: membership._id.toString(),
  status: membership.status,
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
  remainingDays: remainingDays(membership.endDate),
  createdAt: membership.createdAt,
});

// Phase 6: activation now lives in utils/paymentConfirmation.confirmPayment, which is the
// single pathway used by POST /api/payments/verify and (from Stage 5) the webhook. This
// seam deliberately only computes the window so there is never a second date rule.
const buildVerifiedWindow = async ({ activeEndDate = null, durationInMonths }) =>
  computeMembershipWindow({ activeEndDate, durationInMonths });

const purchaseMembership = async (req, res, next) => {
  try {
    const { planId } = req.body;
    if (!planId || !mongoose.Types.ObjectId.isValid(planId)) {
      return res.status(400).json({ success: false, message: 'A valid plan id is required' });
    }

    // Price and duration always come from the database, never from the request body.
    const plan = await Plan.findOne({ _id: planId, isActive: true });
    if (!plan) return res.status(404).json({ success: false, message: 'Plan not found or inactive' });

    const existingPending = await Membership.findOne({ userId: req.user._id, status: 'Pending' });
    if (existingPending) {
      return res.status(409).json({
        success: false,
        message: 'You already have a pending purchase. Complete or cancel it before buying again.',
        membership: serializeMembership(existingPending, null),
      });
    }

    // Dates stay null until a verified payment assigns them (Phase 6).
    const membership = await Membership.create({
      userId: req.user._id,
      planId: plan._id,
      status: 'Pending',
      startDate: null,
      endDate: null,
    });

    return res.status(201).json({
      success: true,
      message: 'Purchase recorded. Membership activates after payment is verified.',
      membership: serializeMembership(membership, plan),
    });
  } catch (error) {
    // The partial unique index is the real guard against two concurrent purchases.
    if (error && error.code === DUPLICATE_KEY) {
      return res.status(409).json({
        success: false,
        message: 'You already have a pending purchase for this account',
      });
    }
    return next(error);
  }
};

// Lazy expiry: an Active row whose endDate has passed is reported as Expired.
const expireStale = async (userId) => {
  const now = new Date();
  await Membership.updateMany(
    { userId, status: 'Active', endDate: { $lte: now } },
    { $set: { status: 'Expired' } }
  );
};

const getMyMembership = async (req, res, next) => {
  try {
    await expireStale(req.user._id);

    const active = await Membership.findOne({ userId: req.user._id, status: 'Active' })
      .sort({ endDate: -1 })
      .populate('planId');

    if (active) {
      return res.status(200).json({
        success: true,
        membership: serializeMembership(active, active.planId),
      });
    }

    const pending = await Membership.findOne({ userId: req.user._id, status: 'Pending' })
      .sort({ createdAt: -1 })
      .populate('planId');

    return res.status(200).json({
      success: true,
      membership: pending ? serializeMembership(pending, pending.planId) : null,
    });
  } catch (error) {
    return next(error);
  }
};

const getHistory = async (req, res, next) => {
  try {
    await expireStale(req.user._id);

    // Scoped to the authenticated user: no user id is ever read from the request.
    const memberships = await Membership.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .populate('planId');

    return res.status(200).json({
      success: true,
      count: memberships.length,
      memberships: memberships.map((m) => serializeMembership(m, m.planId)),
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = { purchaseMembership, getMyMembership, getHistory, buildVerifiedWindow };
