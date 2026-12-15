// Replaces the legacy non-partial unique index on Payment.razorpayOrderId with a partial
// unique index so DEMO rows (which intentionally have no Razorpay order id) never collide
// on a missing field. Index-only migration: no payment/user/membership document is touched.
const LEGACY_ORDER_INDEX = 'razorpayOrderId_1';

const ignoreMissing = (error, codes) => {
  if (!error) return;
  if (codes.includes(error.code) || codes.includes(error.codeName)) return;
  throw error;
};

const ensurePaymentIndexes = async () => {
  const Payment = require('../models/Payment');
  const collection = Payment.collection;

  // Create all indexes defined on the current Payment schema first.
  // This ensures partial unique indexes (razorpayOrderId_partial_unique,
  // razorpayPaymentId, demoOrderId_partial_unique, demoPaymentId_partial_unique)
  // are in place before any legacy index is removed, so uniqueness is never
  // absent during the migration window. Payment.createIndexes() is idempotent.
  await Payment.createIndexes();

  // Remove the old non-partial unique index after the replacement partial indexes
  // are confirmed present. Legacy databases may still carry it from earlier releases.
  let indexes = [];
  try {
    indexes = await collection.indexes();
  } catch (error) {
    if (!error || error.codeName !== 'NamespaceNotFound') throw error;
  }

  const legacy = indexes.find(
    (index) =>
      index.name === LEGACY_ORDER_INDEX &&
      index.unique === true &&
      !index.partialFilterExpression &&
      !index.sparse
  );
  if (legacy) {
    await collection
      .dropIndex(LEGACY_ORDER_INDEX)
      .catch((error) => ignoreMissing(error, [26, 27, 'IndexNotFound', 'NamespaceNotFound']));
  }
};

module.exports = { ensurePaymentIndexes };
