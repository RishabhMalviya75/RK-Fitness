// Synthetic fixture audit: every fixture is invented, uses reserved example.test emails
// and fixture-owned ids, validates against the real models, and is cleaned up by exact
// fixture id/email only (never with a broad delete).
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const User = require('../models/User');
const Plan = require('../models/Plan');
const Membership = require('../models/Membership');
const Payment = require('../models/Payment');
const WebhookEvent = require('../models/WebhookEvent');
const {
  SYNTHETIC_EMAIL_DOMAIN,
  fixtureIds,
  memberAuth,
  adminAuth,
  buildSyntheticFixtures,
} = require('../fixtures/synthetic');
const { connectTestDb, disconnectTestDb } = require('./helpers');

const fixtures = buildSyntheticFixtures(new Date('2026-12-15T12:00:00.000Z'));
const FIXTURE_EMAILS = [memberAuth.email, adminAuth.email];
const CANARY_EMAIL = 'canary.keep.not-owned@example.test';

const fixtureOwnedIds = Object.values(fixtureIds);
const cleanupFixtureRecords = async () => {
  // Delete only records created from the fixture ids / fixture emails, never a blanket
  // delete, so unrelated pre-existing accounts can never be removed.
  await WebhookEvent.deleteMany({ _id: { $in: [fixtureIds.refundAuditEvent] } });
  await Payment.deleteMany({
    _id: {
      $in: [
        fixtureIds.demoCapturedPayment,
        fixtureIds.demoFailedPayment,
        fixtureIds.razorpayRefundSourcePayment,
      ],
    },
  });
  await Membership.deleteMany({
    _id: { $in: Object.values(fixtures.memberships).map((membership) => membership._id) },
  });
  await Plan.deleteMany({ _id: { $in: [fixtureIds.planMonthly] } });
  await User.deleteMany({ email: { $in: FIXTURE_EMAILS } });
};

test('synthetic fixtures contain only reserved test data and validate against models', async () => {
  const serialized = JSON.stringify(fixtures);
  assert.equal(serialized.includes('rzp_live_'), false, 'no live gateway key values');
  assert.equal(serialized.includes('@gmail.'), false);
  assert.equal(serialized.includes('@yahoo.'), false);

  for (const auth of [fixtures.memberAuth, fixtures.adminAuth]) {
    assert.match(auth.email, new RegExp(`@${SYNTHETIC_EMAIL_DOMAIN.replace('.', '\\.')}$`));
    assert.match(auth.name, /^Synthetic /);
    assert.match(auth.phone, /^\+9199999\d{5}$/);
    assert.ok(mongoose.Types.ObjectId.isValid(auth.tokenPayload.id));
    assert.equal('passwordHash' in auth, false, 'fixtures never embed password hashes');
    const user = new User({ ...auth, passwordHash: 'test-only-hash-placeholder' });
    await user.validate();
  }

  assert.equal(fixtures.memberAuth.role, 'user');
  assert.equal(fixtures.adminAuth.role, 'admin');
  assert.equal(fixtures.memberAuth.tokenPayload.role, 'user');
  assert.equal(fixtures.adminAuth.tokenPayload.role, 'admin');
  assert.notEqual(fixtures.memberAuth.email, fixtures.adminAuth.email);
  assert.ok(Object.values(fixtureIds).every((id) => mongoose.Types.ObjectId.isValid(id)));

  for (const key of ['active', 'pending', 'scheduled', 'expired']) {
    const membership = new Membership(fixtures.memberships[key]);
    await membership.validate();
  }
  assert.equal(new Membership(fixtures.memberships.active).status, 'Active');
  assert.equal(new Membership(fixtures.memberships.pending).status, 'Pending');
  assert.equal(new Membership(fixtures.memberships.expired).status, 'Expired');
  assert.equal(fixtures.memberships.pending.startDate, null);
  assert.ok(new Date(fixtures.memberships.active.endDate) > new Date(fixtures.generatedAt));
  assert.ok(new Date(fixtures.memberships.scheduled.startDate) > new Date(fixtures.generatedAt));
  assert.ok(new Date(fixtures.memberships.expired.endDate) < new Date(fixtures.generatedAt));
  assert.equal(fixtures.memberships.closedCheckout.status, 'Expired');
  assert.equal(fixtures.memberships.closedCheckout.startDate, null);

  await new Plan(fixtures.plan).validate();

  const demoCaptured = new Payment(fixtures.payments.demoCaptured);
  await demoCaptured.validate();
  assert.equal(demoCaptured.provider, 'DEMO');
  assert.equal(demoCaptured.simulated, true);
  assert.equal(demoCaptured.status, 'Captured');
  assert.match(demoCaptured.demoOrderId, /^demo_order_/);
  assert.match(demoCaptured.demoPaymentId, /^demo_pay_/);
  assert.equal(demoCaptured.razorpayOrderId, undefined);
  assert.equal(demoCaptured.razorpayPaymentId, undefined);

  const demoFailed = new Payment(fixtures.payments.demoFailed);
  await demoFailed.validate();
  assert.equal(demoFailed.provider, 'DEMO');
  assert.equal(demoFailed.simulated, true);
  assert.equal(demoFailed.status, 'Failed');
  assert.equal(demoFailed.demoPaymentId, undefined);

  const refundPayment = new Payment(fixtures.refund.payment);
  await refundPayment.validate();
  assert.equal(refundPayment.provider, 'RAZORPAY');
  assert.equal(refundPayment.simulated, false);
  assert.equal(refundPayment.status, 'Captured');

  const refundEvent = new WebhookEvent(fixtures.refund.event);
  await refundEvent.validate();
  assert.equal(refundEvent.status, 'Ignored');
  assert.equal(refundEvent.activated, false);
  assert.match(refundEvent.error, /membership left unchanged/);
  assert.equal(fixtures.refund.membershipEffect, 'unchanged');
});

test('synthetic fixtures round-trip in the isolated test database and clean up only themselves', async (t) => {
  await connectTestDb();
  t.after(async () => {
    await cleanupFixtureRecords();
    await User.deleteMany({ email: CANARY_EMAIL });
    await disconnectTestDb();
  });

  await cleanupFixtureRecords();
  let canary;
  try {
    const hash = 'test-fixture-only-not-a-login-hash';
    await User.create([
      {
        ...fixtures.memberAuth,
        _id: fixtures.memberAuth.tokenPayload.id,
        passwordHash: hash,
      },
      {
        ...fixtures.adminAuth,
        _id: fixtures.adminAuth.tokenPayload.id,
        passwordHash: hash,
      },
    ]);
    canary = await User.create({
      _id: new mongoose.Types.ObjectId(),
      name: 'Unrelated Canary',
      email: CANARY_EMAIL,
      phone: '+919999900099',
      passwordHash: hash,
    });
    await Plan.create(fixtures.plan);
    await Membership.create([
      fixtures.memberships.active,
      fixtures.memberships.pending,
      fixtures.memberships.scheduled,
      fixtures.memberships.expired,
    ]);
    await Payment.create([
      fixtures.payments.demoCaptured,
      fixtures.payments.demoFailed,
      fixtures.refund.payment,
    ]);
    await WebhookEvent.create(fixtures.refund.event);

    const admin = await User.findOne({ email: fixtures.adminAuth.email });
    assert.equal(admin.role, 'admin');
    const active = await Membership.findById(fixtures.ids.activeMembership);
    assert.equal(active.status, 'Active');
    const captured = await Payment.findById(fixtures.ids.demoCapturedPayment);
    assert.equal(captured.provider, 'DEMO');
    assert.equal(captured.simulated, true);
    const failed = await Payment.findById(fixtures.ids.demoFailedPayment);
    assert.equal(failed.status, 'Failed');
    const refundEvent = await WebhookEvent.findById(fixtures.ids.refundAuditEvent);
    assert.equal(refundEvent.eventType, 'refund.processed');
    assert.equal(refundEvent.status, 'Ignored');

    await cleanupFixtureRecords();

    assert.equal(await User.countDocuments({ email: { $in: FIXTURE_EMAILS } }), 0);
    assert.equal(await Plan.countDocuments({ _id: fixtureIds.planMonthly }), 0);
    assert.equal(
      await Membership.countDocuments({ _id: { $in: fixtureOwnedIds } }),
      0
    );
    assert.equal(await Payment.countDocuments({ userId: fixtureIds.memberUser }), 0);
    assert.equal(await WebhookEvent.countDocuments({ _id: fixtureIds.refundAuditEvent }), 0);
    // Unrelated accounts are not fixture-owned and must survive fixture cleanup.
    assert.equal(await User.countDocuments({ _id: canary._id }), 1);
  } finally {
    // The canary is owned by this test and removed explicitly even if an assertion failed.
    if (canary) await User.deleteOne({ _id: canary._id, email: CANARY_EMAIL });
  }
});
