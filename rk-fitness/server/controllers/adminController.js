// Stage 7.3.1 Steps 1-6: admin dashboard, users, memberships and payments listings.
// These endpoints are strictly read-only: queries and aggregations only, never a write.
const User = require('../models/User');
const Membership = require('../models/Membership');
const Payment = require('../models/Payment');
const Plan = require('../models/Plan');

// Legacy Payment rows without a provider field are Razorpay rows.
const paymentProviderOf = (payment) =>
  payment && payment.provider === 'DEMO' ? 'DEMO' : 'RAZORPAY';
const isSimulatedPayment = (payment) =>
  paymentProviderOf(payment) === 'DEMO' || Boolean(payment && payment.simulated === true);
const paymentReference = (payment) => {
  if (!payment) return null;
  return isSimulatedPayment(payment)
    ? payment.demoPaymentId || null
    : payment.razorpayPaymentId || null;
};
const SIMULATED_PAYMENT_MATCH = {
  $or: [{ provider: 'DEMO' }, { simulated: true }],
};

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const utcMonthKey = (date) =>
  `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;

const utcMonthLabel = (date) => `${MONTH_NAMES[date.getUTCMonth()]} ${date.getUTCFullYear()}`;

const isCurrentActive = (membership, now) =>
  membership.status === 'Active' &&
  Boolean(membership.startDate) &&
  Boolean(membership.endDate) &&
  new Date(membership.startDate) <= now &&
  new Date(membership.endDate) > now;

const ALLOWED_USER_STATUSES = new Set(['all', 'active', 'scheduled', 'pending', 'expired', 'none']);
const ALLOWED_MEMBERSHIP_STATUSES = new Set(['all', 'Active', 'Scheduled', 'Pending', 'Expired']);
const ALLOWED_PAYMENT_STATUSES = new Set([
  'all',
  'Created',
  'Pending',
  'Captured',
  'Failed',
  'Refunded',
]);
const PLAN_EDITABLE_FIELDS = [
  'name',
  'durationInMonths',
  'price',
  'description',
  'benefits',
  'isRecommended',
  'isActive',
];
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const MAX_SEARCH_LENGTH = 120;
const UTC_DAY_MS = 24 * 60 * 60 * 1000;
const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;
const MAX_PLAN_NAME_LENGTH = 80;
const MAX_PLAN_DESCRIPTION_LENGTH = 500;
const MAX_PLAN_DURATION_MONTHS = 120;
const MAX_PLAN_BENEFITS = 20;

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const parsePositiveInteger = (value, fallback, max = null) => {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) return null;
  if (max !== null && parsed > max) return null;
  return parsed;
};

// Same priority order as the aggregation used for status filters:
// current Active -> Pending -> Scheduled -> Expired -> none.
const summarizeMemberships = (memberships, now) => {
  let hasActive = false;
  let hasPending = false;
  let hasScheduled = false;
  let hasExpired = false;

  for (const membership of memberships) {
    if (membership.status === 'Pending') {
      hasPending = true;
    } else if (membership.status === 'Expired') {
      hasExpired = true;
    } else if (membership.status === 'Active') {
      const startDate = membership.startDate ? new Date(membership.startDate) : null;
      const endDate = membership.endDate ? new Date(membership.endDate) : null;
      if (startDate && endDate && startDate <= now && endDate > now) hasActive = true;
      else if (startDate && startDate > now) hasScheduled = true;
      else if (endDate && endDate <= now) hasExpired = true;
    }
  }

  const membershipStatus = hasActive
    ? 'active'
    : hasPending
      ? 'pending'
      : hasScheduled
        ? 'scheduled'
        : hasExpired
          ? 'expired'
          : 'none';

  return { membershipStatus, hasScheduledRenewal: hasScheduled };
};

const anyMembershipMatches = (condition) => ({
  $anyElementTrue: {
    $map: {
      input: '$memberships',
      as: 'membership',
      in: condition,
    },
  },
});

const membershipFlagFields = (now) => ({
  hasActiveMembership: anyMembershipMatches({
    $and: [
      { $eq: ['$$membership.status', 'Active'] },
      { $ne: ['$$membership.startDate', null] },
      { $lte: ['$$membership.startDate', now] },
      { $ne: ['$$membership.endDate', null] },
      { $gt: ['$$membership.endDate', now] },
    ],
  }),
  hasPendingMembership: anyMembershipMatches({
    $eq: ['$$membership.status', 'Pending'],
  }),
  hasScheduledMembership: anyMembershipMatches({
    $and: [
      { $eq: ['$$membership.status', 'Active'] },
      { $ne: ['$$membership.startDate', null] },
      { $gt: ['$$membership.startDate', now] },
    ],
  }),
  hasExpiredMembership: anyMembershipMatches({
    $or: [
      { $eq: ['$$membership.status', 'Expired'] },
      {
        $and: [
          { $eq: ['$$membership.status', 'Active'] },
          { $ne: ['$$membership.endDate', null] },
          { $lte: ['$$membership.endDate', now] },
        ],
      },
    ],
  }),
});

const membershipStatusFields = {
  membershipStatus: {
    $switch: {
      branches: [
        { case: '$hasActiveMembership', then: 'active' },
        { case: '$hasPendingMembership', then: 'pending' },
        { case: '$hasScheduledMembership', then: 'scheduled' },
        { case: '$hasExpiredMembership', then: 'expired' },
      ],
      default: 'none',
    },
  },
  hasScheduledRenewal: '$hasScheduledMembership',
};

const parseCommonListQuery = (query) => {
  const page = parsePositiveInteger(query.page, DEFAULT_PAGE);
  if (page === null) return { error: 'page must be a positive integer' };

  const limit = parsePositiveInteger(query.limit, DEFAULT_LIMIT, MAX_LIMIT);
  if (limit === null) {
    return { error: `limit must be a positive integer no greater than ${MAX_LIMIT}` };
  }

  let search;
  if (query.search !== undefined) {
    if (typeof query.search !== 'string') {
      return { error: 'search must be a single string value' };
    }
    search = query.search.trim();
    if (search.length > MAX_SEARCH_LENGTH) {
      return { error: `search must be at most ${MAX_SEARCH_LENGTH} characters` };
    }
    if (search === '') search = undefined;
  }

  return { page, limit, search };
};

// Strict YYYY-MM-DD parsing; returns the inclusive UTC day boundaries.
const parseUtcDateOnly = (value) => {
  if (typeof value !== 'string') return null;
  const match = DATE_ONLY_PATTERN.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  // Date.UTC remaps years 0-99 to 1900-1999, so reject them outright.
  if (year < 100) return null;

  const start = new Date(Date.UTC(year, month - 1, day));
  if (
    start.getUTCFullYear() !== year ||
    start.getUTCMonth() !== month - 1 ||
    start.getUTCDate() !== day
  ) {
    return null;
  }

  return { start, endExclusive: new Date(start.getTime() + UTC_DAY_MS) };
};

const isValidObjectId = (value) =>
  typeof value === 'string' && OBJECT_ID_PATTERN.test(value);

const serializeAdminPlan = (plan) => ({
  id: plan._id.toString(),
  name: plan.name,
  durationInMonths: plan.durationInMonths,
  price: plan.price,
  description: plan.description,
  benefits: Array.isArray(plan.benefits) ? plan.benefits : [],
  isActive: plan.isActive !== false,
  isRecommended: plan.isRecommended === true,
  createdAt: plan.createdAt,
  updatedAt: plan.updatedAt,
});

// Validates the complete resulting plan state. PUT calls this with the existing
// document so omitted fields keep their stored values while still being validated.
const validatePlanPayload = (body, existingPlan = null) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Request body must be a JSON object' };
  }

  const unknownFields = Object.keys(body).filter(
    (field) => !PLAN_EDITABLE_FIELDS.includes(field)
  );
  if (unknownFields.length > 0) {
    return { error: `Unknown field(s): ${unknownFields.join(', ')}` };
  }

  const merged = existingPlan
    ? {
        name: existingPlan.name,
        durationInMonths: existingPlan.durationInMonths,
        price: existingPlan.price,
        description: existingPlan.description,
        benefits: existingPlan.benefits,
        isRecommended: existingPlan.isRecommended === true,
        isActive: existingPlan.isActive !== false,
      }
    : { isRecommended: false, isActive: true };

  for (const field of PLAN_EDITABLE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(body, field)) {
      merged[field] = body[field];
    }
  }

  if (typeof merged.name !== 'string') {
    return { error: 'name must be a string between 2 and 80 characters' };
  }
  const name = merged.name.trim();
  if (name.length < 2 || name.length > MAX_PLAN_NAME_LENGTH) {
    return { error: 'name must be a string between 2 and 80 characters' };
  }

  if (
    !Number.isInteger(merged.durationInMonths) ||
    merged.durationInMonths < 1 ||
    merged.durationInMonths > MAX_PLAN_DURATION_MONTHS
  ) {
    return { error: 'durationInMonths must be an integer between 1 and 120' };
  }

  if (
    typeof merged.price !== 'number' ||
    !Number.isFinite(merged.price) ||
    merged.price < 0
  ) {
    return { error: 'price must be a finite number greater than or equal to 0' };
  }

  if (typeof merged.description !== 'string') {
    return { error: 'description must be a string between 1 and 500 characters' };
  }
  const description = merged.description.trim();
  if (
    description.length < 1 ||
    description.length > MAX_PLAN_DESCRIPTION_LENGTH
  ) {
    return { error: 'description must be a string between 1 and 500 characters' };
  }

  if (
    !Array.isArray(merged.benefits) ||
    merged.benefits.length > MAX_PLAN_BENEFITS
  ) {
    return { error: 'benefits must be an array of at most 20 non-empty strings' };
  }
  const benefits = [];
  for (const benefit of merged.benefits) {
    if (typeof benefit !== 'string') {
      return { error: 'benefits must be an array of at most 20 non-empty strings' };
    }
    const trimmed = benefit.trim();
    if (trimmed.length === 0) {
      return { error: 'benefits must be an array of at most 20 non-empty strings' };
    }
    benefits.push(trimmed);
  }

  if (typeof merged.isRecommended !== 'boolean') {
    return { error: 'isRecommended must be a boolean' };
  }
  if (typeof merged.isActive !== 'boolean') {
    return { error: 'isActive must be a boolean' };
  }

  return {
    value: {
      name,
      durationInMonths: merged.durationInMonths,
      price: merged.price,
      description,
      benefits,
      isRecommended: merged.isRecommended,
      isActive: merged.isActive,
    },
  };
};

const membershipEffectiveStatusExpression = (now) => ({
  $switch: {
    branches: [
      { case: { $eq: ['$status', 'Pending'] }, then: 'Pending' },
      { case: { $eq: ['$status', 'Expired'] }, then: 'Expired' },
      {
        case: {
          $and: [
            { $eq: ['$status', 'Active'] },
            { $gt: ['$startDate', now] },
          ],
        },
        then: 'Scheduled',
      },
      {
        case: {
          $and: [
            { $eq: ['$status', 'Active'] },
            { $lte: ['$endDate', now] },
          ],
        },
        then: 'Expired',
      },
      {
        case: {
          $and: [
            { $eq: ['$status', 'Active'] },
            { $ne: ['$startDate', null] },
            { $lte: ['$startDate', now] },
            { $ne: ['$endDate', null] },
            { $gt: ['$endDate', now] },
          ],
        },
        then: 'Active',
      },
    ],
    default: 'Expired',
  },
});

const getDashboard = async (req, res, next) => {
  try {
    // One time boundary for every membership and revenue predicate in this request.
    const now = new Date();

    const currentActive = {
      status: 'Active',
      startDate: { $lte: now },
      endDate: { $gt: now },
    };

    // Includes stale Active rows whose endDate passed before the lazy per-user
    // expiry happened to run; those are reported as expired without rewriting them.
    const expired = {
      $or: [
        { status: 'Expired' },
        { status: 'Active', endDate: { $lte: now } },
      ],
    };

    // Six UTC calendar months: the current month and the previous five.
    const trendMonths = Array.from({ length: 6 }, (_, index) => {
      const monthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + index, 1));
      return {
        month: utcMonthKey(monthDate),
        label: utcMonthLabel(monthDate),
        amount: 0,
        currency: 'INR',
      };
    });
    const trendStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1));

    const [
      totalMembers,
      activeMembersResult,
      pendingMemberships,
      expiredMemberships,
      capturedPayments,
      revenueResult,
      simulatedCapturedPayments,
      simulatedRevenueResult,
      revenueGroups,
      planDistributionResult,
      recentUsers,
      recentPayments,
    ] = await Promise.all([
      User.countDocuments({ role: 'user' }),
      // Group before counting so a user with several current records counts once.
      Membership.aggregate([
        { $match: currentActive },
        { $group: { _id: '$userId' } },
        { $count: 'total' },
      ]),
      Membership.countDocuments({ status: 'Pending' }),
      Membership.countDocuments(expired),
      Payment.countDocuments({ status: 'Captured' }),
      Payment.aggregate([
        { $match: { status: 'Captured' } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
      // Simulated Demo records are counted separately as well, so real and simulated
      // revenue can never be conflated in the admin totals.
      Payment.countDocuments({ status: 'Captured', ...SIMULATED_PAYMENT_MATCH }),
      Payment.aggregate([
        { $match: { status: 'Captured', ...SIMULATED_PAYMENT_MATCH } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
      Payment.aggregate([
        {
          $match: {
            status: 'Captured',
            createdAt: { $gte: trendStart, $lte: now },
          },
        },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m', date: '$createdAt', timezone: 'UTC' } },
            amount: { $sum: '$amount' },
          },
        },
      ]),
      // Group by plan and user first so distinct members are counted per plan.
      Membership.aggregate([
        { $match: currentActive },
        { $group: { _id: { planId: '$planId', userId: '$userId' } } },
        { $group: { _id: '$_id.planId', activeMembers: { $sum: 1 } } },
        {
          $lookup: {
            from: 'plans',
            localField: '_id',
            foreignField: '_id',
            as: 'plan',
          },
        },
        { $unwind: { path: '$plan', preserveNullAndEmptyArrays: true } },
        {
          $project: {
            _id: 0,
            planId: '$_id',
            name: { $ifNull: ['$plan.name', 'Plan unavailable'] },
            durationInMonths: { $ifNull: ['$plan.durationInMonths', null] },
            activeMembers: 1,
          },
        },
        { $sort: { activeMembers: -1, name: 1 } },
      ]),
      User.find({ role: 'user' })
        .sort({ createdAt: -1, _id: -1 })
        .limit(5)
        .select('_id name createdAt')
        .lean(),
      Payment.find({})
        .sort({ createdAt: -1, _id: -1 })
        .limit(5)
        .select(
          '_id userId planId amount currency status razorpayPaymentId demoPaymentId provider simulated createdAt'
        )
        .lean(),
    ]);

    // Second stage: batch-load everything the five recent rows depend on.
    const recentUserIds = recentUsers.map((user) => user._id);
    const transactionUserIds = [...new Set(recentPayments.map((payment) => payment.userId.toString()))];
    const transactionPlanIds = [...new Set(recentPayments.map((payment) => payment.planId.toString()))];

    const [recentMemberships, transactionUsers, transactionPlans] = await Promise.all([
      Membership.find({
        userId: { $in: recentUserIds },
        $or: [
          currentActive,
          { status: 'Pending' },
          { status: 'Active', startDate: { $gt: now } },
        ],
      })
        .select('userId planId status startDate endDate createdAt')
        .sort({ createdAt: -1, _id: -1 })
        .lean(),
      User.find({ _id: { $in: transactionUserIds } }).select('name').lean(),
      Plan.find({ _id: { $in: transactionPlanIds } }).select('name').lean(),
    ]);

    const membershipsByUser = new Map();
    for (const membership of recentMemberships) {
      const key = membership.userId.toString();
      if (!membershipsByUser.has(key)) membershipsByUser.set(key, []);
      membershipsByUser.get(key).push(membership);
    }

    const registrationPicks = recentUsers.map((user) => {
      const candidates = membershipsByUser.get(user._id.toString()) || [];
      // A current membership always wins over a queued renewal.
      const active = candidates.find((membership) => isCurrentActive(membership, now));
      if (active) return { user, membership: active, status: 'Active' };
      const pending = candidates.find((membership) => membership.status === 'Pending');
      if (pending) return { user, membership: pending, status: 'Pending' };
      const scheduled = candidates.find(
        (membership) =>
          membership.status === 'Active' &&
          Boolean(membership.startDate) &&
          new Date(membership.startDate) > now
      );
      if (scheduled) return { user, membership: scheduled, status: 'Scheduled' };
      return { user, membership: null, status: null };
    });

    // Third stage: one lookup for every plan referenced by the registrations.
    const registrationPlanIds = [
      ...new Set(
        registrationPicks
          .filter((pick) => pick.membership)
          .map((pick) => pick.membership.planId.toString())
      ),
    ];
    const registrationPlans =
      registrationPlanIds.length > 0
        ? await Plan.find({ _id: { $in: registrationPlanIds } }).select('name').lean()
        : [];

    const registrationPlanNames = new Map(
      registrationPlans.map((plan) => [plan._id.toString(), plan.name])
    );
    const transactionUserNames = new Map(
      transactionUsers.map((user) => [user._id.toString(), user.name])
    );
    const transactionPlanNames = new Map(
      transactionPlans.map((plan) => [plan._id.toString(), plan.name])
    );

    const revenueByMonth = new Map(revenueGroups.map((row) => [row._id, row.amount]));
    const revenueTrend = trendMonths.map((entry) => ({
      ...entry,
      amount: revenueByMonth.get(entry.month) || 0,
    }));

    const planDistribution = planDistributionResult.map((row) => ({
      planId: row.planId ? row.planId.toString() : null,
      name: row.name || 'Plan unavailable',
      durationInMonths: row.durationInMonths ?? null,
      activeMembers: row.activeMembers,
    }));

    const recentRegistrations = registrationPicks.map(({ user, membership, status }) => ({
      id: user._id.toString(),
      name: user.name,
      createdAt: user.createdAt,
      membership: membership
        ? {
            status,
            planName: registrationPlanNames.get(membership.planId.toString()) || 'Plan unavailable',
          }
        : null,
    }));

    const recentTransactions = recentPayments.map((payment) => {
      const provider = paymentProviderOf(payment);
      const simulated = isSimulatedPayment(payment);
      return {
        id: payment._id.toString(),
        memberName: transactionUserNames.get(payment.userId.toString()) || 'Member unavailable',
        planName: transactionPlanNames.get(payment.planId.toString()) || 'Plan unavailable',
        amount: payment.amount,
        currency: payment.currency,
        status: payment.status,
        // The member-facing reference is the provider payment id, never the order id.
        reference: paymentReference(payment),
        provider,
        simulated,
        createdAt: payment.createdAt,
      };
    });

    return res.status(200).json({
      success: true,
      metrics: {
        totalMembers,
        activeMembers: activeMembersResult[0]?.total || 0,
        pendingMemberships,
        expiredMemberships,
        capturedPayments,
        // Amounts stay in paise; the client formats them for display.
        grossCapturedRevenue: revenueResult[0]?.total || 0,
        // Simulated Demo rows are a clearly labelled subset of the totals above.
        simulatedCapturedPayments,
        simulatedGrossCapturedRevenue: simulatedRevenueResult[0]?.total || 0,
        currency: 'INR',
      },
      revenueTrend,
      planDistribution,
      recentRegistrations,
      recentTransactions,
    });
  } catch (error) {
    return next(error);
  }
};

const listUsers = async (req, res, next) => {
  try {
    const page = parsePositiveInteger(req.query.page, DEFAULT_PAGE);
    if (page === null) {
      return res.status(400).json({ success: false, message: 'page must be a positive integer' });
    }

    const limit = parsePositiveInteger(req.query.limit, DEFAULT_LIMIT, MAX_LIMIT);
    if (limit === null) {
      return res.status(400).json({
        success: false,
        message: `limit must be a positive integer no greater than ${MAX_LIMIT}`,
      });
    }

    let search;
    if (req.query.search !== undefined) {
      if (typeof req.query.search !== 'string') {
        return res.status(400).json({ success: false, message: 'search must be a single string value' });
      }
      search = req.query.search.trim();
      if (search.length > MAX_SEARCH_LENGTH) {
        return res.status(400).json({
          success: false,
          message: `search must be at most ${MAX_SEARCH_LENGTH} characters`,
        });
      }
      if (search === '') search = undefined;
    }

    const status = req.query.status === undefined ? 'all' : req.query.status;
    if (typeof status !== 'string' || !ALLOWED_USER_STATUSES.has(status)) {
      return res.status(400).json({
        success: false,
        message: 'status must be one of all, active, scheduled, pending, expired, none',
      });
    }

    const now = new Date();
    const userMatch = { role: 'user' };
    if (search) {
      // User text is escaped before it becomes part of a regular expression.
      const pattern = escapeRegex(search);
      userMatch.$or = [
        { name: { $regex: pattern, $options: 'i' } },
        { email: { $regex: pattern, $options: 'i' } },
        { phone: { $regex: pattern, $options: 'i' } },
      ];
    }

    const skip = (page - 1) * limit;
    let users;
    let total;

    if (status === 'all') {
      // Default view: paginate users first, then batch-load only this page's memberships.
      const [documents, count] = await Promise.all([
        User.find(userMatch)
          .sort({ createdAt: -1, _id: -1 })
          .skip(skip)
          .limit(limit)
          .select('_id name email phone createdAt')
          .lean(),
        User.countDocuments(userMatch),
      ]);

      const userIds = documents.map((user) => user._id);
      const memberships =
        userIds.length > 0
          ? await Membership.find({ userId: { $in: userIds } })
              .select('userId status startDate endDate')
              .lean()
          : [];

      const membershipsByUser = new Map();
      for (const membership of memberships) {
        const key = membership.userId.toString();
        if (!membershipsByUser.has(key)) membershipsByUser.set(key, []);
        membershipsByUser.get(key).push(membership);
      }

      users = documents.map((user) => {
        const summary = summarizeMemberships(membershipsByUser.get(user._id.toString()) || [], now);
        return {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          phone: user.phone,
          createdAt: user.createdAt,
          membershipStatus: summary.membershipStatus,
          hasScheduledRenewal: summary.hasScheduledRenewal,
        };
      });
      total = count;
    } else {
      // Status views: compute the effective status in the database, then paginate.
      const [result] = await User.aggregate([
        { $match: userMatch },
        {
          $lookup: {
            from: 'memberships',
            localField: '_id',
            foreignField: 'userId',
            as: 'memberships',
          },
        },
        { $addFields: membershipFlagFields(now) },
        { $addFields: membershipStatusFields },
        { $match: { membershipStatus: status } },
        {
          $facet: {
            users: [
              { $sort: { createdAt: -1, _id: -1 } },
              { $skip: skip },
              { $limit: limit },
              {
                $project: {
                  _id: 0,
                  id: { $toString: '$_id' },
                  name: 1,
                  email: 1,
                  phone: 1,
                  createdAt: 1,
                  membershipStatus: 1,
                  hasScheduledRenewal: 1,
                },
              },
            ],
            total: [{ $count: 'value' }],
          },
        },
      ]);

      users = result?.users || [];
      total = result?.total?.[0]?.value || 0;
    }

    return res.status(200).json({
      success: true,
      users,
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return next(error);
  }
};

const listMemberships = async (req, res, next) => {
  try {
    const parsed = parseCommonListQuery(req.query);
    if (parsed.error) {
      return res.status(400).json({ success: false, message: parsed.error });
    }
    const { page, limit, search } = parsed;

    const status = req.query.status === undefined ? 'all' : req.query.status;
    if (typeof status !== 'string' || !ALLOWED_MEMBERSHIP_STATUSES.has(status)) {
      return res.status(400).json({
        success: false,
        message: 'status must be one of all, Active, Scheduled, Pending, Expired',
      });
    }

    const now = new Date();
    const membershipMatch = {};

    if (search) {
      // Resolve matching members first so the membership filter can use userId directly.
      const pattern = escapeRegex(search);
      const matchingUsers = await User.find({
        $or: [
          { name: { $regex: pattern, $options: 'i' } },
          { email: { $regex: pattern, $options: 'i' } },
        ],
      })
        .select('_id')
        .lean();

      if (matchingUsers.length === 0) {
        return res.status(200).json({
          success: true,
          memberships: [],
          pagination: { page, limit, total: 0, totalPages: 0 },
        });
      }

      membershipMatch.userId = { $in: matchingUsers.map((user) => user._id) };
    }

    const skip = (page - 1) * limit;
    const [result] = await Membership.aggregate([
      { $match: membershipMatch },
      { $addFields: { effectiveStatus: membershipEffectiveStatusExpression(now) } },
      ...(status === 'all' ? [] : [{ $match: { effectiveStatus: status } }]),
      { $sort: { createdAt: -1, _id: -1 } },
      {
        $facet: {
          memberships: [
            { $skip: skip },
            { $limit: limit },
            {
              $project: {
                _id: 0,
                id: { $toString: '$_id' },
                userId: 1,
                planId: 1,
                startDate: 1,
                endDate: 1,
                status: '$effectiveStatus',
                createdAt: 1,
              },
            },
          ],
          total: [{ $count: 'value' }],
        },
      },
    ]);

    const pageMemberships = result?.memberships || [];
    const total = result?.total?.[0]?.value || 0;

    const userIds = [
      ...new Set(
        pageMemberships
          .map((membership) => membership.userId)
          .filter(Boolean)
          .map((id) => id.toString())
      ),
    ];
    const planIds = [
      ...new Set(
        pageMemberships
          .map((membership) => membership.planId)
          .filter(Boolean)
          .map((id) => id.toString())
      ),
    ];

    const [members, plans] = await Promise.all([
      userIds.length > 0
        ? User.find({ _id: { $in: userIds } }).select('name email').lean()
        : [],
      planIds.length > 0
        ? Plan.find({ _id: { $in: planIds } }).select('name durationInMonths').lean()
        : [],
    ]);

    const memberById = new Map(members.map((member) => [member._id.toString(), member]));
    const planById = new Map(plans.map((plan) => [plan._id.toString(), plan]));

    const memberships = pageMemberships.map((membership) => {
      const member = membership.userId ? memberById.get(membership.userId.toString()) : null;
      const plan = membership.planId ? planById.get(membership.planId.toString()) : null;
      return {
        id: membership.id,
        member: member
          ? { id: member._id.toString(), name: member.name, email: member.email }
          : null,
        plan: plan
          ? { id: plan._id.toString(), name: plan.name, durationInMonths: plan.durationInMonths }
          : null,
        startDate: membership.startDate,
        endDate: membership.endDate,
        status: membership.status,
        createdAt: membership.createdAt,
      };
    });

    return res.status(200).json({
      success: true,
      memberships,
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return next(error);
  }
};

const listPayments = async (req, res, next) => {
  try {
    const parsed = parseCommonListQuery(req.query);
    if (parsed.error) {
      return res.status(400).json({ success: false, message: parsed.error });
    }
    const { page, limit, search } = parsed;

    const status = req.query.status === undefined ? 'all' : req.query.status;
    if (typeof status !== 'string' || !ALLOWED_PAYMENT_STATUSES.has(status)) {
      return res.status(400).json({
        success: false,
        message: 'status must be one of all, Created, Pending, Captured, Failed, Refunded',
      });
    }

    let from;
    if (req.query.from !== undefined) {
      from = parseUtcDateOnly(req.query.from);
      if (!from) {
        return res.status(400).json({
          success: false,
          message: 'from must be a valid date in YYYY-MM-DD format',
        });
      }
    }

    let to;
    if (req.query.to !== undefined) {
      to = parseUtcDateOnly(req.query.to);
      if (!to) {
        return res.status(400).json({
          success: false,
          message: 'to must be a valid date in YYYY-MM-DD format',
        });
      }
    }

    if (from && to && from.start > to.start) {
      return res.status(400).json({ success: false, message: 'from must not be later than to' });
    }

    const paymentMatch = {};
    if (status !== 'all') paymentMatch.status = status;
    if (from || to) {
      paymentMatch.createdAt = {};
      if (from) paymentMatch.createdAt.$gte = from.start;
      // $lt the next UTC midnight keeps the whole `to` day inclusive without millisecond rounding.
      if (to) paymentMatch.createdAt.$lt = to.endExclusive;
    }

    if (search) {
      // Search member identity plus the payment reference only; never secrets or order ids.
      const pattern = escapeRegex(search);
      const memberPattern = { $regex: pattern, $options: 'i' };
      const matchingUsers = await User.find({
        $or: [{ name: memberPattern }, { email: memberPattern }],
      })
        .select('_id')
        .lean();

      const searchConditions = [
        { razorpayPaymentId: memberPattern },
        { demoPaymentId: memberPattern },
      ];
      if (matchingUsers.length > 0) {
        searchConditions.push({ userId: { $in: matchingUsers.map((user) => user._id) } });
      }
      paymentMatch.$or = searchConditions;
    }

    const skip = (page - 1) * limit;
    const [result] = await Payment.aggregate([
      { $match: paymentMatch },
      { $sort: { createdAt: -1, _id: -1 } },
      {
        $facet: {
          payments: [
            { $skip: skip },
            { $limit: limit },
            {
              $project: {
                _id: 0,
                id: { $toString: '$_id' },
                userId: 1,
                planId: 1,
                membershipId: {
                  $cond: [
                    { $ne: ['$membershipId', null] },
                    { $toString: '$membershipId' },
                    null,
                  ],
                },
                amount: 1,
                currency: 1,
                status: 1,
                razorpayPaymentId: 1,
                demoPaymentId: 1,
                provider: { $ifNull: ['$provider', 'RAZORPAY'] },
                simulated: { $ifNull: ['$simulated', false] },
                createdAt: 1,
              },
            },
          ],
          total: [{ $count: 'value' }],
        },
      },
    ]);

    const pagePayments = result?.payments || [];
    const total = result?.total?.[0]?.value || 0;

    const userIds = [
      ...new Set(
        pagePayments
          .map((payment) => payment.userId)
          .filter(Boolean)
          .map((id) => id.toString())
      ),
    ];
    const planIds = [
      ...new Set(
        pagePayments
          .map((payment) => payment.planId)
          .filter(Boolean)
          .map((id) => id.toString())
      ),
    ];

    const [members, plans] = await Promise.all([
      userIds.length > 0
        ? User.find({ _id: { $in: userIds } }).select('name email').lean()
        : [],
      planIds.length > 0
        ? Plan.find({ _id: { $in: planIds } }).select('name durationInMonths').lean()
        : [],
    ]);

    const memberById = new Map(members.map((member) => [member._id.toString(), member]));
    const planById = new Map(plans.map((plan) => [plan._id.toString(), plan]));

    const payments = pagePayments.map((payment) => {
      const member = payment.userId ? memberById.get(payment.userId.toString()) : null;
      const plan = payment.planId ? planById.get(payment.planId.toString()) : null;
      const provider = paymentProviderOf(payment);
      const simulated = isSimulatedPayment(payment);
      return {
        id: payment.id,
        member: member
          ? { id: member._id.toString(), name: member.name, email: member.email }
          : null,
        plan: plan
          ? { id: plan._id.toString(), name: plan.name, durationInMonths: plan.durationInMonths }
          : null,
        membershipId: payment.membershipId,
        amount: payment.amount,
        currency: payment.currency,
        status: payment.status,
        reference: paymentReference(payment),
        provider,
        simulated,
        createdAt: payment.createdAt,
      };
    });

    return res.status(200).json({
      success: true,
      payments,
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return next(error);
  }
};

const listPlans = async (req, res, next) => {
  try {
    // Admin listing includes retired plans; creation order is newest first.
    const plans = await Plan.find({}).sort({ createdAt: -1, _id: -1 });
    return res.status(200).json({
      success: true,
      plans: plans.map(serializeAdminPlan),
    });
  } catch (error) {
    return next(error);
  }
};

const createPlan = async (req, res, next) => {
  try {
    const validation = validatePlanPayload(req.body);
    if (validation.error) {
      return res.status(400).json({ success: false, message: validation.error });
    }

    // The unique name index is the concurrency-safe duplicate guard.
    const plan = await Plan.create(validation.value);
    return res.status(201).json({ success: true, plan: serializeAdminPlan(plan) });
  } catch (error) {
    if (error && error.code === 11000) {
      return res.status(409).json({ success: false, message: 'Plan name already exists' });
    }
    return next(error);
  }
};

const updatePlan = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid plan id' });
    }

    const existing = await Plan.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Plan not found' });
    }

    const validation = validatePlanPayload(req.body, existing);
    if (validation.error) {
      return res.status(400).json({ success: false, message: validation.error });
    }

    // Atomic, validator-backed update of the complete editable plan state.
    const plan = await Plan.findByIdAndUpdate(
      req.params.id,
      { $set: validation.value },
      { returnDocument: 'after', runValidators: true }
    );
    if (!plan) {
      return res.status(404).json({ success: false, message: 'Plan not found' });
    }

    return res.status(200).json({ success: true, plan: serializeAdminPlan(plan) });
  } catch (error) {
    if (error && error.code === 11000) {
      return res.status(409).json({ success: false, message: 'Plan name already exists' });
    }
    return next(error);
  }
};

const updatePlanStatus = async (req, res, next) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid plan id' });
    }

    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ success: false, message: 'Request body must be a JSON object' });
    }

    const unknownFields = Object.keys(body).filter((field) => field !== 'isActive');
    if (unknownFields.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Unknown field(s): ${unknownFields.join(', ')}`,
      });
    }
    if (
      !Object.prototype.hasOwnProperty.call(body, 'isActive') ||
      typeof body.isActive !== 'boolean'
    ) {
      return res.status(400).json({ success: false, message: 'isActive must be a boolean' });
    }

    // Only the flag changes; historical memberships and payments are untouched.
    const plan = await Plan.findByIdAndUpdate(
      req.params.id,
      { $set: { isActive: body.isActive } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!plan) {
      return res.status(404).json({ success: false, message: 'Plan not found' });
    }

    return res.status(200).json({ success: true, plan: serializeAdminPlan(plan) });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getDashboard,
  listUsers,
  listMemberships,
  listPayments,
  listPlans,
  createPlan,
  updatePlan,
  updatePlanStatus,
};
