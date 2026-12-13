// Audit trail for Razorpay webhook deliveries (Phase 6, Stage 5).
//
// Deliberately minimal: ids, event type, outcome and a sanitized error message. No secrets,
// no card data, no customer personal data, no full payment payload. Being a separate
// collection makes these rows easy to inspect and expire; it does NOT make them tamper-proof —
// anyone with database write access can alter them.
const mongoose = require('mongoose');

const webhookEventSchema = new mongoose.Schema(
  {
    eventId: { type: String },
    eventType: { type: String, required: true },
    status: {
      type: String,
      enum: ['Processing', 'Processed', 'Ignored', 'Failed'],
      required: true,
    },
    razorpayOrderId: { type: String },
    razorpayPaymentId: { type: String },
    // Where this event took the Payment record, when it changed it.
    paymentStatus: { type: String },
    activated: { type: Boolean, default: false },
    error: { type: String },
    receivedAt: { type: Date, required: true, default: Date.now },
    // When the current attempt was claimed; null means the previous attempt already ended,
    // so the next delivery may reclaim the row immediately.
    startedAt: { type: Date, default: undefined },
    // Only a temporary failure may be reclaimed by a later delivery of the same event.
    retryable: { type: Boolean, default: false },
    completedAt: { type: Date },
  },
  { timestamps: true }
);

// At most one audit row per Razorpay event id. Events without a usable id are excluded, so
// several of them can still be recorded and investigated. This is a partial unique index and
// is independent of the TTL index below: Mongo allows several indexes on the same collection.
webhookEventSchema.index(
  { eventId: 1 },
  { unique: true, partialFilterExpression: { eventId: { $type: 'string' } }, name: 'one_row_per_event' }
);
webhookEventSchema.index({ status: 1, receivedAt: -1 });
// Retention: audit rows are kept for 180 days. `receivedAt` is required and defaulted, so every
// row carries the TTL field. Retention is enforced by the TTL index below, NOT by deleteStale().
webhookEventSchema.statics.RETENTION_DAYS = 180;
const RETENTION_SECONDS = 180 * 24 * 60 * 60;
webhookEventSchema.index(
  { receivedAt: 1 },
  { expireAfterSeconds: RETENTION_SECONDS, name: 'retention_180_days' }
);
// Manual cleanup, kept for one-off use. Normal expiry needs no scheduler: MongoDB's TTL monitor
// deletes expired rows on its own, but it runs about once a minute, so deletion is asynchronous
// and a row can outlive the window by up to that interval; it never deletes early.

webhookEventSchema.statics.deleteStale = function deleteStale(now = new Date()) {
  const cutoff = new Date(now.getTime() - this.RETENTION_DAYS * 24 * 60 * 60 * 1000);
  return this.deleteMany({ receivedAt: { $lt: cutoff } });
};

module.exports = mongoose.model('WebhookEvent', webhookEventSchema);
