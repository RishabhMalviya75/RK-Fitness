// Synthetic-only fixtures for tests, demos and documentation.
//
// Every value in this module is invented for a student demonstration project. It contains
// no real customers, payments, secrets, credentials or database exports:
//   - emails use the reserved `.test` TLD under `example.test` (RFC 2606);
//   - names start with "Synthetic"; phone numbers are visibly repetitive placeholders;
//   - `testOnlyPassword` is public fixture text, not a credential. Tests hash it in memory
//     when they need a login-capable synthetic user and never write it to a real database;
//   - Demo payment ids use the product's `demo_order_` / `demo_pay_` prefixes, so they can
//     never be mistaken for Razorpay identifiers;
//   - the refund fixture is an audit-only WebhookEvent using `synthetic_` placeholders and
//     no signature, matching the open business rule that refunds do not revoke membership.
//
// Consumers must delete only records created from these fixture ids/emails. Never run a
// cleanup against the application database or against accounts you did not create.
const DAY_MS = 24 * 60 * 60 * 1000;

const SYNTHETIC_EMAIL_DOMAIN = 'example.test';
const SYNTHETIC_PHONE_PREFIX = '+9199999';
const SYNTHETIC_PASSWORD = 'synthetic-test-password-not-a-real-credential';

// Deterministic ObjectId strings so fixture-owned records can be deleted precisely.
const hexId = (value) => value.toString(16).padStart(24, '0');
const fixtureIds = Object.freeze({
  memberUser: hexId(0x1001),
  adminUser: hexId(0x1002),
  planMonthly: hexId(0x1010),
  activeMembership: hexId(0x1101),
  pendingMembership: hexId(0x1102),
  scheduledMembership: hexId(0x1103),
  expiredMembership: hexId(0x1104),
  closedCheckoutMembership: hexId(0x1105),
  demoCapturedPayment: hexId(0x1201),
  demoFailedPayment: hexId(0x1202),
  razorpayRefundSourcePayment: hexId(0x1203),
  refundAuditEvent: hexId(0x1301),
});

const memberAuth = Object.freeze({
  name: 'Synthetic Member',
  email: `synthetic.member@${SYNTHETIC_EMAIL_DOMAIN}`,
  phone: `${SYNTHETIC_PHONE_PREFIX}00001`,
  role: 'user',
  testOnlyPassword: SYNTHETIC_PASSWORD,
  tokenPayload: Object.freeze({ id: fixtureIds.memberUser, role: 'user' }),
});

const adminAuth = Object.freeze({
  name: 'Synthetic Admin',
  email: `synthetic.admin@${SYNTHETIC_EMAIL_DOMAIN}`,
  phone: `${SYNTHETIC_PHONE_PREFIX}00002`,
  role: 'admin',
  testOnlyPassword: SYNTHETIC_PASSWORD,
  tokenPayload: Object.freeze({ id: fixtureIds.adminUser, role: 'admin' }),
});

// Builds a complete set of synthetic fixture shapes relative to `now` so "active",
// "scheduled" and "expired" stay meaningful whenever tests or a local demo run.
const buildSyntheticFixtures = (now = new Date()) => {
  const nowMs = new Date(now).getTime();
  if (Number.isNaN(nowMs)) throw new TypeError('now must be a valid date');
  const iso = (offsetDays) => new Date(nowMs + offsetDays * DAY_MS).toISOString();

  const amount = 99900;
  const planSnapshot = {
    planId: fixtureIds.planMonthly,
    name: 'Synthetic Monthly Plan',
    durationInMonths: 1,
    amount,
  };

  return {
    generatedAt: iso(0),
    ids: fixtureIds,
    memberAuth: { ...memberAuth, tokenPayload: { ...memberAuth.tokenPayload } },
    adminAuth: { ...adminAuth, tokenPayload: { ...adminAuth.tokenPayload } },
    plan: {
      _id: fixtureIds.planMonthly,
      name: 'Synthetic Monthly Plan',
      durationInMonths: 1,
      price: 999,
      description: 'Synthetic fixture plan for demonstration and tests; not a real offer.',
      benefits: ['Synthetic fixture benefit'],
      isActive: true,
    },
    memberships: {
      active: {
        _id: fixtureIds.activeMembership,
        userId: fixtureIds.memberUser,
        planId: fixtureIds.planMonthly,
        status: 'Active',
        startDate: iso(-10),
        endDate: iso(20),
      },
      pending: {
        _id: fixtureIds.pendingMembership,
        userId: fixtureIds.memberUser,
        planId: fixtureIds.planMonthly,
        status: 'Pending',
        startDate: null,
        endDate: null,
      },
      scheduled: {
        _id: fixtureIds.scheduledMembership,
        userId: fixtureIds.memberUser,
        planId: fixtureIds.planMonthly,
        status: 'Active',
        startDate: iso(20),
        endDate: iso(50),
      },
      expired: {
        _id: fixtureIds.expiredMembership,
        userId: fixtureIds.memberUser,
        planId: fixtureIds.planMonthly,
        status: 'Expired',
        startDate: iso(-40),
        endDate: iso(-10),
      },
      // Shape of a checkout closed by a failed/cancelled payment (null dates). The app closes
      // these via update-only helpers, so Mongoose document validation is intentionally not
      // applied to this reference shape.
      closedCheckout: {
        _id: fixtureIds.closedCheckoutMembership,
        userId: fixtureIds.memberUser,
        planId: fixtureIds.planMonthly,
        status: 'Expired',
        startDate: null,
        endDate: null,
      },
    },
    payments: {
      demoCaptured: {
        _id: fixtureIds.demoCapturedPayment,
        userId: fixtureIds.memberUser,
        membershipId: fixtureIds.activeMembership,
        planId: fixtureIds.planMonthly,
        planSnapshot,
        provider: 'DEMO',
        simulated: true,
        demoOrderId: 'demo_order_f1c7a0d1e2f3a4b5c6d7e8f9',
        demoPaymentId: 'demo_pay_f1c7a0d1e2f3a4b5c6d7e8f9',
        confirmedVia: 'demo',
        amount,
        currency: 'INR',
        status: 'Captured',
      },
      demoFailed: {
        _id: fixtureIds.demoFailedPayment,
        userId: fixtureIds.memberUser,
        membershipId: fixtureIds.expiredMembership,
        planId: fixtureIds.planMonthly,
        planSnapshot,
        provider: 'DEMO',
        simulated: true,
        demoOrderId: 'demo_order_a11ced00fa11ed00fa11ed00',
        amount,
        currency: 'INR',
        status: 'Failed',
      },
    },
    // Refund policy fixture: a synthetic Razorpay-style captured payment (non-simulated)
    // plus the audit-only refund event. Placeholders are deliberately prefixed `synthetic_`
    // and are not valid gateway ids or signatures. The membership row is left unchanged.
    refund: {
      payment: {
        _id: fixtureIds.razorpayRefundSourcePayment,
        userId: fixtureIds.memberUser,
        membershipId: fixtureIds.activeMembership,
        planId: fixtureIds.planMonthly,
        planSnapshot,
        provider: 'RAZORPAY',
        simulated: false,
        razorpayOrderId: 'synthetic_order_fixture_refund',
        razorpayPaymentId: 'synthetic_payment_fixture_refund',
        confirmedVia: 'webhook',
        amount,
        currency: 'INR',
        status: 'Captured',
      },
      event: {
        _id: fixtureIds.refundAuditEvent,
        eventId: 'evt_synthetic_fixture_refund_processed',
        eventType: 'refund.processed',
        status: 'Ignored',
        razorpayOrderId: 'synthetic_order_fixture_refund',
        razorpayPaymentId: 'synthetic_payment_fixture_refund',
        paymentStatus: undefined,
        activated: false,
        error: 'Full refund recorded: membership left unchanged',
        receivedAt: iso(0),
      },
      membershipEffect: 'unchanged',
    },
  };
};

module.exports = {
  SYNTHETIC_EMAIL_DOMAIN,
  SYNTHETIC_PHONE_PREFIX,
  SYNTHETIC_PASSWORD,
  fixtureIds,
  memberAuth,
  adminAuth,
  buildSyntheticFixtures,
};
