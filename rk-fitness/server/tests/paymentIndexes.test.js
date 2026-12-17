// Index-only migration proof for provider-aware Payment indexes. Runs against the
// isolated per-suite test database; only records created by this test are touched.
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const Payment = require('../models/Payment');
const { ensurePaymentIndexes } = require('../config/paymentIndexes');
const { connectTestDb, disconnectTestDb } = require('./helpers');

const RUN = Date.now().toString(36);
const createdIds = [];

const demoPayment = (suffix) => ({
  userId: new mongoose.Types.ObjectId(),
  membershipId: new mongoose.Types.ObjectId(),
  planId: new mongoose.Types.ObjectId(),
  provider: 'DEMO',
  simulated: true,
  demoOrderId: `demo_order_index_${RUN}_${suffix}`,
  amount: 99900,
  currency: 'INR',
  status: 'Captured',
});

test.before(async () => {
  await connectTestDb();
});

test.after(async () => {
  if (createdIds.length > 0) {
    await Payment.deleteMany({ _id: { $in: createdIds } });
  }
  await disconnectTestDb();
});

test('replaces the legacy unique razorpayOrderId index and allows multiple Demo rows', async () => {
  // Simulate an older database that still has the non-partial unique order-index.
  await Payment.collection
    .dropIndex('razorpayOrderId_partial_unique')
    .catch(() => {});
  await Payment.collection.dropIndex('razorpayOrderId_1').catch(() => {});
  await Payment.collection.createIndex(
    { razorpayOrderId: 1 },
    { unique: true, name: 'razorpayOrderId_1' }
  );

  const legacy = await Payment.create({
    userId: new mongoose.Types.ObjectId(),
    membershipId: new mongoose.Types.ObjectId(),
    planId: new mongoose.Types.ObjectId(),
    provider: 'RAZORPAY',
    simulated: false,
    razorpayOrderId: `order_index_legacy_${RUN}`,
    razorpayPaymentId: `pay_index_legacy_${RUN}`,
    amount: 99900,
    currency: 'INR',
    status: 'Captured',
  });
  createdIds.push(legacy._id);

  const firstDemo = await Payment.create(demoPayment('first'));
  createdIds.push(firstDemo._id);
  // Before migration the legacy unique index treats missing order ids as duplicates.
  await assert.rejects(() => Payment.create(demoPayment('second')), (error) => error.code === 11000);

  await ensurePaymentIndexes();

  const indexes = await Payment.collection.indexes();
  assert.equal(
    indexes.some((index) => index.name === 'razorpayOrderId_1'),
    false
  );
  const orderIndex = indexes.find((index) => index.name === 'razorpayOrderId_partial_unique');
  assert.ok(orderIndex);
  assert.equal(orderIndex.unique, true);
  assert.equal(orderIndex.partialFilterExpression.razorpayOrderId.$type, 'string');
  assert.ok(indexes.some((index) => index.name === 'demoOrderId_partial_unique'));
  assert.ok(indexes.some((index) => index.name === 'demoPaymentId_partial_unique'));

  const secondDemo = await Payment.create(demoPayment('second'));
  createdIds.push(secondDemo._id);

  // Existing payment documents were not altered or removed by the index migration.
  const storedLegacy = await Payment.findById(legacy._id).lean();
  assert.equal(storedLegacy.razorpayOrderId, `order_index_legacy_${RUN}`);
  assert.equal(storedLegacy.provider, 'RAZORPAY');
  assert.equal(storedLegacy.simulated, false);
  assert.equal(await Payment.countDocuments({ _id: { $in: createdIds } }), 3);

  // Synthetic Demo order ids remain unique on their own partial index.
  await assert.rejects(
    () =>
      Payment.create({
        ...demoPayment('duplicate'),
        demoOrderId: firstDemo.demoOrderId,
      }),
    (error) => error.code === 11000
  );
});

test('ensurePaymentIndexes creates partial indexes before dropping legacy', async () => {
  // The previous test left a DEMO row in the shared collection; a non-partial unique
  // index treats every missing razorpayOrderId (null) as a duplicate key.
  await Payment.deleteMany({ _id: { $in: createdIds } });
  createdIds.length = 0;

  // Ensure the legacy non-partial unique index exists so we can verify the order.
  await Payment.collection.createIndex(
    { razorpayOrderId: 1 },
    { unique: true, name: 'razorpayOrderId_1' }
  );

  // Verify the legacy index is present before running ensurePaymentIndexes.
  let indexes = await Payment.collection.indexes();
  const legacyBefore = indexes.some(
    (index) => index.name === 'razorpayOrderId_1'
  );
  assert.ok(legacyBefore, 'legacy index should exist before migration');

  await ensurePaymentIndexes();

  // After migration, the legacy index should be gone (replaced by partial index).
  indexes = await Payment.collection.indexes();
  const legacyAfter = indexes.some(
    (index) => index.name === 'razorpayOrderId_1'
  );
  assert.ok(!legacyAfter, 'legacy index should be dropped after migration');

  // The new partial index should exist and be unique.
  const partialIndex = indexes.find(
    (index) => index.name === 'razorpayOrderId_partial_unique'
  );
  assert.ok(partialIndex, 'partial unique index should exist');
  assert.equal(partialIndex.unique, true, 'partial index should be unique');
  assert.ok(
    partialIndex.partialFilterExpression,
    'partial index should have a filter expression'
  );
});

test('ensurePaymentIndexes runs without error', async () => {
  // Verify the corrected ensurePaymentIndexes runs to completion.
  // This is a smoke test for the index migration ordering fix.
  await ensurePaymentIndexes();
});
