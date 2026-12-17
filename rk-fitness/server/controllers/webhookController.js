// Razorpay webhook receiver (Phase 6, Stage 5).
//
// Trust model: the endpoint is public, so the HMAC over the exact raw body is the ONLY proof
// that a delivery is genuine. Everything else in the payload is treated as untrusted input.
// The user is therefore derived from our own Payment row, never from the event, and the
// gateway is re-queried before anything is activated.
const Payment = require('../models/Payment');
const WebhookEvent = require('../models/WebhookEvent');
const razorpay = require('../config/razorpay');
const { verifyWebhookSignature } = require('../utils/verifySignature');
const { confirmPayment, ConfirmationError } = require('../utils/paymentConfirmation');
const {
  expireStalePendingMemberships,
  closePendingMembership,
} = require('../utils/pendingPurchase');

const ENGINE = 'node';
// A Processing row older than this is treated as a crash leftover and may be reclaimed.
const STALE_AFTER_MS = 2 * 60 * 1000;

const claimAuditRow = async ({ eventId, eventType, orderId, paymentId }) => {
  const now = new Date();
  try {
    // Create-then-process: the unique eventId index turns a concurrent duplicate into a
    // duplicate-key error on the second insert, so only one request does the work.
    const row = await WebhookEvent.create({
      eventId,
      eventType,
      status: 'Processing',
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      receivedAt: now,
      startedAt: now,
    });
    return { row, duplicate: false };
  } catch (error) {
    if (error && error.code !== 11000) throw error;
  }

  // A finalized row (Processed/Ignored/Failed) is not processed again, except a temporary
  // failure (retryable), which a later delivery may claim. A Processing row is reclaimable
  // only once stale, so a live concurrent delivery is never duplicated.
  const staleBefore = new Date(now.getTime() - STALE_AFTER_MS);
  const existing = await WebhookEvent.findOne({ eventId });
  if (existing && existing.status === 'Processing' && existing.startedAt && existing.startedAt >= staleBefore) {
    return { row: existing, duplicate: true };
  }
  if (existing && existing.status !== 'Processing' && !existing.retryable) {
    return { row: existing, duplicate: true };
  }
  // One atomic claim: succeed only if the row is still the one we judged reclaimable.
  const reclaimed = await WebhookEvent.findOneAndUpdate(
    {
      eventId,
      $or: [
        { status: 'Failed', retryable: true },
        { status: 'Processing', startedAt: null },
        { status: 'Processing', startedAt: { $lt: staleBefore } },
      ],
    },
    {
      $set: {
        status: 'Processing',
        retryable: false,
        startedAt: now,
        error: undefined,
        completedAt: undefined,
        eventType,
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
      },
    },
    { returnDocument: 'after' }
  );
  if (!reclaimed) {
    // Either the first delivery created the row between our two reads, or another retry
    // reclaimed it first. Both mean someone else owns the work right now.
    return { row: await WebhookEvent.findOne({ eventId }), duplicate: true };
  }
  return { row: reclaimed, duplicate: false };
};

// Loads the stored Payment for an event. An event that names an order we never issued is
// ignored, not failed: it is not ours, so there is nothing to act on and nothing to retry.
const loadPayment = async ({ orderId, paymentId }) => {
  if (orderId) return Payment.findOne({ razorpayOrderId: orderId });
  if (paymentId) return Payment.findOne({ razorpayPaymentId: paymentId });
  return null;
};

const handleCaptured = async ({ row, orderId, paymentId, payload }) => {
  const payment = await loadPayment({ orderId, paymentId });
  if (!payment) return { status: 'Ignored', error: 'No payment order matches this event' };

  // Ownership comes from our row; the "payment entity" id must agree with the stored order.
  if (payload && payload.order_id && payload.order_id !== payment.razorpayOrderId) {
    return { status: 'Ignored', error: 'Event order does not match the stored payment' };
  }

  // The gateway is always asked for its own view of the payment: the event payload is input
  // we cannot trust for state, amount or currency, and it is only used to find the order.
  const client = razorpay.getClient();
  const gatewayPayment = await client.payments.fetch(paymentId || payment.razorpayPaymentId);
  if (!gatewayPayment) {
    throw new ConfirmationError(502, 'Could not confirm the payment with the gateway');
  }

  // The gateway has confirmed capture, so a stale checkout may be closed first: confirmPayment
  // revives a closed Pending row, and capture always wins over expiry.
  await expireStalePendingMemberships({ membershipId: payment.membershipId });

  const confirmResult = await confirmPayment({
    expectedUserId: payment.userId,
    razorpayOrderId: payment.razorpayOrderId,
    razorpayPaymentId: paymentId || gatewayPayment.id,
    gatewayPayment,
    provenance: 'webhook',
  });

  return { status: 'Processed', paymentStatus: 'Captured', activated: confirmResult.activated };
};

const handleFailed = async ({ orderId, paymentId }) => {
  const payment = await loadPayment({ orderId, paymentId });
  if (!payment) return { status: 'Ignored', error: 'No payment order matches this event' };

  // Only a still-unpaid order may move to Failed. A late failure event must never undo a
  // Captured (or Refunded) payment, and a different payment id is never written over.
  const updated = await Payment.findOneAndUpdate(
    {
      _id: payment._id,
      status: { $in: ['Created', 'Pending'] },
      $or: [{ razorpayPaymentId: { $exists: false } }, { razorpayPaymentId: null }, { razorpayPaymentId: paymentId }],
    },
    { $set: { status: 'Failed', ...(paymentId ? { razorpayPaymentId: paymentId } : {}) } },
    { returnDocument: 'after' }
  );

  if (!updated) {
    // A retry may arrive after the Payment was already marked Failed (for example, the first
    // attempt released the slot but its audit write failed). Releasing is idempotent; a
    // Captured/Refunded row is still never touched.
    const current = await Payment.findById(payment._id);
    if (current && current.status === 'Failed') {
      await closePendingMembership(payment.membershipId);
      return { status: 'Processed', paymentStatus: 'Failed' };
    }
    return { status: 'Ignored', error: 'Payment already settled; failure not applied' };
  }

  // Verified failure releases the single pending slot. The Payment row stays Failed forever,
  // and the membership keeps null dates so it is visibly a closed checkout, not a term.
  await closePendingMembership(payment.membershipId);
  return { status: 'Processed', paymentStatus: 'Failed' };
};

const handleRefund = async ({ orderId, paymentId, refundEntity }) => {
  const payment = await loadPayment({ orderId, paymentId });
  if (!payment) return { status: 'Ignored', error: 'No payment order matches this event' };

  // A partial refund does not make the purchase refunded, and this code has no approved
  // policy for revoking access. Record the event and change nothing: whether a refund should
  // expire a membership (and after how long) is a business decision, documented in README.
  const refunded = refundEntity && typeof refundEntity.amount === 'number' ? refundEntity.amount : undefined;
  const differs = typeof refunded === 'number' && typeof payment.amount === 'number' && refunded < payment.amount;
  return {
    status: 'Ignored',
    error: differs ? 'Partial refund: membership left unchanged' : 'Full refund recorded: membership left unchanged',
  };
};

const processEvent = async ({ row, event, orderId, paymentId }) => {
  const eventType = String(event.event || '');
  const payload = event.payload && event.payload.payment && event.payload.payment.entity;

  if (eventType === 'payment.captured') {
    return handleCaptured({ row, orderId, paymentId, payload });
  }
  if (eventType === 'payment.failed') {
    return handleFailed({ orderId, paymentId });
  }
  if (eventType === 'refund.processed' || eventType.startsWith('refund.')) {
    // A refund event carries the refund under payload.refund.entity; the order/payment are
    // on the parent payment. Read the amount from wherever Razorpay placed it.
    const refundEntity = (event.payload && event.payload.refund && event.payload.refund.entity) || payload;
    return handleRefund({ orderId, paymentId, refundEntity });
  }
  // Unknown or unhandled event types are audited and acknowledged, never guessed at.
  return { status: 'Ignored', error: 'Event type is not handled' };
};

// Razorpay expects a 2xx promptly; a non-2xx makes it retry the same delivery.
const receiveWebhook = async (req, res) => {
  const rawBody = req.rawBody;
  const signature = req.get('X-Razorpay-Signature');

  let verified = false;
  try {
    verified = verifyWebhookSignature({ rawBody, signature });
  } catch (error) {
    // The secret is not configured: refuse deliveries rather than trust them.
    return res.status(500).json({ success: false, message: 'Webhook is not configured' });
  }
  if (!verified) {
    return res.status(400).json({ success: false, message: 'Invalid webhook signature' });
  }

  let event;
  try {
    event = JSON.parse(rawBody.toString('utf8'));
  } catch (error) {
    return res.status(400).json({ success: false, message: 'Malformed webhook payload' });
  }

  const payload = event && event.payload && event.payload.payment && event.payload.payment.entity;
  const orderId = (payload && payload.order_id) || undefined;
  const paymentId = (payload && payload.id) || undefined;
  const eventType = (event && event.event) || 'unknown';
  // The header is Razorpay's canonical event id; the body id is only a fallback. Without one
  // there is nothing to deduplicate on, and the partial unique index would let every such
  // delivery insert its own row, so it is refused rather than recorded.
  const headerEventId = req.get('X-Razorpay-Event-Id');
  const eventId =
    (typeof headerEventId === 'string' && headerEventId.trim()) ||
    (typeof event.id === 'string' && event.id.trim()) ||
    undefined;
  if (!eventId) {
    return res.status(400).json({ success: false, message: 'Webhook carries no event id' });
  }

  let row;
  try {
    const claimed = await claimAuditRow({ eventId, eventType, orderId, paymentId });
    row = claimed.row;
    if (claimed.duplicate) {
      // Processed/Ignored and a final failure are done and acknowledged. A live Processing row
      // belongs to another delivery right now: not acknowledged, since it may still fail.
      // On replay/duplicate, the activation is a no-op: the membership is already Active.
      const settled = ['Processed', 'Ignored'].includes(claimed.row.status);
      const finalFailure = claimed.row.status === 'Failed' && !claimed.row.retryable;
      const done = settled || finalFailure;
      return res
        .status(done ? 200 : 500)
        .json({ success: done, status: done ? claimed.row.status : 'Retry', activated: false });
    }
  } catch (error) {
    if (error && error.code === 11000) {
      // Lost the race with a concurrent insert: that delivery owns the work.
      return res.status(200).json({ success: true, status: 'Processing' });
    }
    return res.status(500).json({ success: false, message: 'Webhook could not be recorded' });
  }

  let outcome;
  try {
    if (!payload) {
      outcome = { status: 'Ignored', error: 'Event carries no payment entity' };
    } else {
      outcome = await processEvent({ row, event, orderId, paymentId });
    }
  } catch (error) {
    // Only a sanitized reason is stored: never the body, secrets or gateway internals.
    const reason = error instanceof ConfirmationError ? error.message : 'Unexpected error while processing';
    // Gateway refusals (409) are final: retrying cannot change them. Anything else is a
    // server/gateway failure, and the delivery is not acknowledged so Razorpay retries it.
    const final = error instanceof ConfirmationError && error.status === 409;
    await WebhookEvent.updateOne(
      { _id: row._id },
      { $set: { status: 'Failed', retryable: !final, error: reason, completedAt: new Date(), startedAt: null } }
    ).catch(() => {});
    console.error(`Webhook ${eventType} failed: ${reason}`);
    return res.status(final ? 200 : 500).json({ success: final, status: final ? 'Failed' : 'Retry' });
  }

  await WebhookEvent.updateOne(
    { _id: row._id },
    {
      $set: {
        status: outcome.status,
        retryable: false,
        error: outcome.error,
        paymentStatus: outcome.paymentStatus,
        activated: Boolean(outcome.activated),
        completedAt: new Date(),
      },
    }
  ).catch(() => {});

  return res.status(200).json({ success: true, status: outcome.status, activated: outcome.activated });
};

module.exports = { receiveWebhook, ENGINE };
