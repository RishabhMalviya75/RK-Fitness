// Plan seeder tests. Runs against the isolated test database derived in helpers.js.
const test = require('node:test');
const assert = require('node:assert/strict');

const Plan = require('../models/Plan');
const { seedPlans, DEFAULT_PLANS } = require('../utils/seedPlans');
const { connectTestDb, disconnectTestDb } = require('./helpers');

test.before(async () => {
  await connectTestDb();
});

test.after(async () => {
  await Plan.deleteMany({ name: { $in: DEFAULT_PLANS.map((p) => p.name) } });
  await disconnectTestDb();
});

test('seed inserts the three default plans once', async () => {
  await Plan.deleteMany({ name: { $in: DEFAULT_PLANS.map((p) => p.name) } });

  const results = await seedPlans(Plan);
  assert.equal(results.length, 3);
  assert.ok(results.every((r) => r.inserted), 'all three were inserted');

  const again = await seedPlans(Plan);
  assert.ok(again.every((r) => !r.inserted), 'second run inserts nothing');

  assert.equal(await Plan.countDocuments({ name: { $in: DEFAULT_PLANS.map((p) => p.name) } }), 3);
});

test('seed updates an existing plan instead of skipping it', async () => {
  await Plan.deleteMany({ name: { $in: DEFAULT_PLANS.map((p) => p.name) } });
  await seedPlans(Plan);

  await Plan.updateOne(
    { name: 'Yearly' },
    { $set: { price: 1, durationInMonths: 3, isRecommended: false, isActive: false } }
  );

  const results = await seedPlans(Plan);
  const yearly = results.find((r) => r.name === 'Yearly');
  assert.equal(yearly.inserted, false, 'not re-inserted');
  assert.ok(yearly.modified >= 1, 'the drifted row was actually written');

  const plan = await Plan.findOne({ name: 'Yearly' }).lean();
  assert.equal(plan.price, 8999);
  assert.equal(plan.durationInMonths, 12);
  assert.equal(plan.isRecommended, true);
  assert.equal(plan.isActive, true);
  assert.equal(await Plan.countDocuments({ name: { $in: DEFAULT_PLANS.map((p) => p.name) } }), 3);
});

test('only Yearly is recommended', async () => {
  await Plan.deleteMany({ name: { $in: DEFAULT_PLANS.map((p) => p.name) } });
  await seedPlans(Plan);

  const plans = await Plan.find({ name: { $in: DEFAULT_PLANS.map((p) => p.name) } }).lean();
  const recommended = plans.filter((p) => p.isRecommended).map((p) => p.name);
  assert.deepEqual(recommended, ['Yearly']);

  const byName = Object.fromEntries(plans.map((p) => [p.name, p]));
  assert.equal(byName.Monthly.price, 999);
  assert.equal(byName.Monthly.durationInMonths, 1);
  assert.equal(byName['Half Yearly'].price, 4999);
  assert.equal(byName['Half Yearly'].durationInMonths, 6);
  assert.equal(byName.Yearly.price, 8999);
  assert.equal(byName.Yearly.durationInMonths, 12);
});

test('partial unique index rejects a second Pending membership for one user', async () => {
  const Membership = require('../models/Membership');
  const User = require('../models/User');

  const user = await User.create({
    name: 'Seed Index Tester',
    email: 'test.seedindex@example.test',
    phone: '+919999999998',
    passwordHash: 'test-only-no-login',
  });

  try {
    const plan = await Plan.findOne({ name: 'Monthly' }).lean();
    const base = { userId: user._id, planId: plan._id, status: 'Pending', startDate: null, endDate: null };

    await Membership.create(base);
    await assert.rejects(() => Membership.create(base), (err) => err.code === 11000);

    // A second Active/Expired row is allowed; the index only covers Pending.
    const now = new Date();
    const nextMonth = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    await Membership.create({ ...base, status: 'Active', startDate: now, endDate: nextMonth });
    assert.equal(await Membership.countDocuments({ userId: user._id }), 2);
  } finally {
    await Membership.deleteMany({ userId: user._id });
    await User.deleteOne({ _id: user._id });
  }
});
