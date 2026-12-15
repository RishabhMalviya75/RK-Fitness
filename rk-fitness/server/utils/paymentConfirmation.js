// One place that may turn a verified Razorpay payment into an Active membership.
// Stage 4 calls it from POST /api/payments/verify; Stage 5's webhook must call the
// same function so there is never a second activation pathway with different dates.
const mongoose = require('mongoose');
const Membership = require('../models/Membership');
const Payment = require('../models/Payment');
const Plan = require('../models/Plan');
const User = require('../models/User');
const { computeMembershipWindow } = require('./membershipDates');
const {
  isClosedPendingMembership,
  expireStalePendingMemberships,
} = require('./pendingPurchase');
const {
  newDemoPaymentId,
  isDemoOrderId,
  isDemoPaymentId,
} = require('./demoPaymentIds');

class ConfirmationError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'ConfirmationError';
    this.status = status;
  }
}

const CAPTURED = 'captured';

const isUsableDuration = (value) => Number.isInteger(value) && value > 0;

// The duration this payment bought. New rows carry an immutable purchase-time snapshot, so a
// later Plan edit or deletion cannot change what is granted. Legacy rows (created before the
// snapshot existed) have no purchase-time duration; they fall back to the live Plan, which is
// the only value that can be established. If the plan is gone, activation is refused rather
// than guessing a duration.
const resolveDurationInMonths = async (payment) => {
  const snapshotDuration = payment.planSnapshot && payment.planSnapshot.durationInMonths;
  if (isUsableDuration(snapshotDuration)) return snapshotDuration;

  const plan = await Plan.findById(payment.planId);
  if (!plan) {
    throw new ConfirmationError(
      409,
      'This payment has no purchase-time plan snapshot and its plan no longer exists'
    );
  }
  return plan.durationInMonths;
};

// A snapshot is only an audit copy; it must never disagree with the amount the order was
// created for. A mismatch means the local record is corrupt, so no money is applied.
const assertSnapshotAmount = (payment) => {
  const snapshot = payment.planSnapshot;
  if (!snapshot || !Number.isInteger(snapshot.amount)) return;
  if (snapshot.amount !== payment.amount) {
    throw new ConfirmationError(409, 'The purchase-time snapshot does not match the order amount');
  }
};

// Razorpay reports `amount` as an INTEGER in the smallest currency unit - paise for INR
// (https://razorpay.com/docs/api/payments/fetch-with-id/: "The payment amount in currency
// subunits. For example, for an amount of ₹1 enter 100."). Both sides are compared in paise,
// exactly: a one-paise difference fails, and a rupee reading is never accepted as an alternative
// (it would let a gateway that sent 999 for a 99900 order pass).
const isMinorAmount = (value) => Number.isInteger(value) && value > 0;
const sameMinorAmount = (gatewayAmount, storedAmount) =>
  isMinorAmount(gatewayAmount) && isMinorAmount(storedAmount) && gatewayAmount === storedAmount;

// Only a captured payment may activate. `authorized` means the money is not yet taken.
const assertCaptured = (gatewayPayment) => {
  const status = gatewayPayment && gatewayPayment.status;
  if (status === CAPTURED) return;
  if (!gatewayPayment) throw new ConfirmationError(502, 'Could not confirm the payment with the gateway');
  throw new ConfirmationError(
    409,
    status === 'authorized'
      ? 'The payment is authorized but not captured yet. Your membership activates once the payment is captured.'
      : `The payment is not captured (status: ${status || 'unknown'}). No membership was activated.`
  );
};

// Validates the local records against the gateway's view of the payment.
// Nothing here trusts the request body for amount, currency or ids.
const assertConsistent = (payment, gatewayPayment) => {
  const gatewayOrderId = gatewayPayment.order_id;
  if (gatewayOrderId && gatewayOrderId !== payment.razorpayOrderId) {
    throw new ConfirmationError(409, 'The payment does not belong to this order');
  }
  // A Failed row may carry the id of a failed attempt; a later captured attempt for the same
  // order is a different payment and may replace it. Captured rows remain immutable.
  const knownPaymentId = payment.status === 'Failed' ? null : payment.razorpayPaymentId;
  if (knownPaymentId && knownPaymentId !== gatewayPayment.id) {
    throw new ConfirmationError(409, 'A different payment is already recorded for this order');
  }
  const gatewayAmount = gatewayPayment.amount;
  if (!sameMinorAmount(gatewayAmount, payment.amount)) {
    throw new ConfirmationError(409, 'The paid amount does not match the order amount');
  }
  const gatewayCurrency = gatewayPayment.currency;
  if (gatewayCurrency && gatewayCurrency !== payment.currency) {
    throw new ConfirmationError(409, 'The paid currency does not match the order currency');
  }
};

// Loads the Payment owned by this user, with a clear error for each failure mode.
// `expectedUserId` (Stage 5) lets the trusted webhook path prove ownership without a JWT:
// the caller derives the user from our own stored Payment, never from the event payload.
const findOwnedPayment = async ({ userId, razorpayOrderId, expectedUserId }) => {
  const payment = await Payment.findOne({ razorpayOrderId });
  if (!payment) throw new ConfirmationError(404, 'No payment order was found for this order id');
  const owner = expectedUserId || userId;
  if (!owner || payment.userId.toString() !== owner.toString()) {
    // Same response as "not found": never reveal that another user's order exists.
    throw new ConfirmationError(404, 'No payment order was found for this order id');
  }
  return payment;
};

// Activates the Pending membership this payment belongs to. The conditional update is what
// makes duplicates and concurrent callers harmless: exactly one of them can flip the row,
// and the loser performs no date arithmetic at all.
// Within a MongoDB transaction, this function reads the latest Active membership timeline
// after acquiring per-user serialization, then calculates and applies the new membership window.
// The shared per-user write (membershipActivationVersion increment on the User document) ensures
// competing transactions conflict and retry rather than independently calculating the same window.
// Transaction callback must contain only retry-safe database operations.
// Per the design: external Razorpay API calls are made OUTSIDE the transaction.
const activateMembership = async ({ payment, durationInMonths, session }) => {
  const membership = await Membership.findById(payment.membershipId).session(session || null);
  if (!membership) throw new ConfirmationError(409, 'The membership for this payment no longer exists');
  if (membership.userId.toString() !== payment.userId.toString()) {
    throw new ConfirmationError(409, 'The payment and membership belong to different users');
  }
  if (membership.status !== 'Pending' && !isClosedPendingMembership(membership)) {
    // Already activated (idempotent replay) — report it without touching dates again.
    return { membership, activated: false };
  }

  // === Per-user serialization point ===
  // Acquire a shared write on the user's document to serialize competing activations.
  // The membershipActivationVersion increment ensures concurrent transactions conflict.
  const user = await User.findById(membership.userId).session(session || null);
  if (!user) throw new ConfirmationError(409, 'User not found');
  user.membershipActivationVersion += 1;
  await user.save({ session: session || null });

  // D1: queue after the furthest Active endDate; otherwise start now. Using the maximum end
  // also means a new term cannot extend a pre-existing overlap between stored Active rows.
  // Re-read Active memberships AFTER acquiring the per-user write.
  const active = await Membership.findOne({
    userId: membership.userId,
    status: 'Active',
    _id: { $ne: membership._id },
  })
    .sort({ endDate: -1 })
    .session(session || null);

  const { startDate, endDate } = computeMembershipWindow({
    activeEndDate: active ? active.endDate : null,
    durationInMonths,
  });

  const updated = await Membership.findOneAndUpdate(
    {
      _id: membership._id,
      $or: [
        { status: 'Pending' },
        { status: 'Expired', startDate: null, endDate: null },
      ],
    },
    { $set: { status: 'Active', startDate, endDate } },
    { returnDocument: 'after', session: session || null, context: 'query' }
  );

  if (!updated) {
    // Another request won the race between our read and this update.
    const current = await Membership.findById(membership._id).session(session || null);
    return { membership: current, activated: false };
  }
  return { membership: updated, activated: true };
};

/** Executes a transaction callback with automatic retry handling via MongoDB driver.
 *
 * MongoDB driver v7.x withTransaction() automatically:
 * - Retries the callback for TransientTransactionError (bounded limit)
 * - Handles UnknownTransactionCommitResult by retrying commit() before aborting
 * - Manages session start/end internally
 *
 * The callback must contain only retry-safe database operations (idempotent writes).
 * External Razorpay API calls must remain outside the transaction.
 */
async function runTransactionCallback(callback) {
  const session = await mongoose.startSession();
  try {
    const result = await session.withTransaction(async (txnSession) => {
      // All database operations should use txnSession for transaction consistency.
      // The provided session is the transaction session; pass it to all database operations.
      return callback(txnSession);
    });
    return result;
  } catch (error) {
    throw error;
  } finally {
    await session.endSession().catch(() => {});
  }
}

/** Confirms one Razorpay payment and activates its membership at most once. */
/**
 * Returns { payment, membership, activated } — `activated: false` means the membership was
 * already Active, so the call changed nothing but the Pending membership has been reached
 * (the caller should answer idempotently). A replay of a captured payment whose membership is
 * still Pending (the process died mid-confirmation) completes that activation and returns
 * `activated: true`.
 *
 * `gatewayPayment` is the payment as fetched from Razorpay (or, in tests, a fixture with
 * the same shape). `provenance` records how the confirmation arrived.
 *
 * This function uses a MongoDB transaction with a shared per-user write to serialize
 * competing activations for the same user. External Razorpay API calls are made outside
 * the transaction. The transaction callback contains only retry-safe database operations.
 *
 * Important: The transaction callback may execute more than once due to retries.
 * It must therefore contain only retry-safe database operations.
 * Do not send duplicate external responses, emails, notifications, or gateway requests
 * from inside the callback.
 * Always end the session in a finally block.
 * Ensure a failed transaction cannot leave a Payment claimed while its Membership remains
 * unactivated.
 */
const confirmPayment = async ({
  userId,
  expectedUserId,
  razorpayOrderId,
  razorpayPaymentId,
  gatewayPayment,
  provenance,
}) => {
  // Step 1: Verify payment with Razorpay OUTSIDE the transaction.
  const payment = await findOwnedPayment({ userId, razorpayOrderId, expectedUserId });

  // Razorpay confirmation must never touch a Demo row, and Demo must never depend on
  // Razorpay ids/signatures. Legacy rows without a provider field are Razorpay rows.
  if ((payment.provider && payment.provider !== 'RAZORPAY') || payment.simulated === true) {
    throw new ConfirmationError(409, 'This is not a Razorpay payment');
  }

  if (
    payment.razorpayPaymentId &&
    payment.razorpayPaymentId !== razorpayPaymentId &&
    payment.status !== 'Failed'
  ) {
    throw new ConfirmationError(409, 'A different payment is already recorded for this order');
  }

  assertSnapshotAmount(payment);
  const durationInMonths = await resolveDurationInMonths(payment);

  // Replay: this exact payment is already confirmed. The gateway view is re-checked first
  // (captured + consistent), so a forged or conflicting payment cannot trigger recovery.
  if (payment.status === 'Captured' && payment.razorpayPaymentId === razorpayPaymentId) {
    assertCaptured(gatewayPayment);
    assertConsistent(payment, gatewayPayment);

    // Self-heal: a crash between the payment claim and activation leaves Captured + Pending.
    // activateMembership only flips a row that is still Pending, so a recovery activates once,
    // never extends dates again, and racing replays cannot double-activate.
    // Even within a transaction, the per-user write ensures competing replays conflict.
    const { membership, activated } = await runTransactionCallback(async (session) => {
      return activateMembership({ payment, durationInMonths, session });
    });
    return { payment, membership, activated };
  }

  assertCaptured(gatewayPayment);
  assertConsistent(payment, gatewayPayment);

  // Step 2: Claim the payment AND serialize within a MongoDB transaction.
  // The transaction callback serializes competing activations for the same user
  // via the per-user membershipActivationVersion.
  const result = await runTransactionCallback(async (session) => {
    // Claim the payment atomically within the transaction.
    // Only one caller can move a non-Captured payment to Captured.
    const claimed = await Payment.findOneAndUpdate(
      {
        _id: payment._id,
        status: { $in: ['Created', 'Pending', 'Failed'] },
        $or: [
          // A failed attempt's id never blocks a later captured attempt on the same order.
          { status: 'Failed' },
          { razorpayPaymentId: { $exists: false } },
          { razorpayPaymentId: null },
          { razorpayPaymentId },
        ],
      },
      { $set: { status: 'Captured', razorpayPaymentId, confirmedVia: provenance } },
      { session, returnDocument: 'after' }
    );

    if (!claimed) {
      // Someone else confirmed it first; return the settled state idempotently.
      const settled = await Payment.findById(payment._id);
      if (settled && settled.status === 'Captured' && settled.razorpayPaymentId === razorpayPaymentId) {
        // Same self-heal as the replay above: the winner may still be mid-activation.
        // Even within a transaction, the per-user write ensures competing replays conflict.
        const { membership, activated } = await activateMembership({ payment: settled, durationInMonths, session });
        return { payment: settled, membership, activated };
      }
      throw new ConfirmationError(409, 'This payment is already being processed');
    }

    // Step 3: Activate the membership within the same transaction,
    // after acquiring the per-user serialization write.
    const { membership, activated } = await activateMembership({
      payment: claimed,
      durationInMonths,
      session,
    });

    return { payment: claimed, membership, activated };
  });

  // Step 4: The transaction committed; return its result.
  return result;
};

// Confirms one server-created DEMO order and activates its membership at most once. The
// request only names the synthetic order id: state, amount, payment id and success are all
// produced by the server. Nothing here is a Razorpay transaction.
const confirmDemoPayment = async ({ userId, demoOrderId }) => {
  if (!isDemoOrderId(demoOrderId)) {
    throw new ConfirmationError(400, 'A valid Demo order id is required');
  }

  const payment = await Payment.findOne({
    demoOrderId,
    provider: 'DEMO',
    simulated: true,
  });
  if (!payment || !userId || payment.userId.toString() !== userId.toString()) {
    // Same response as "not found": never reveal that another user's order exists.
    throw new ConfirmationError(404, 'No Demo payment order was found for this order id');
  }

  assertSnapshotAmount(payment);
  const durationInMonths = await resolveDurationInMonths(payment);

  const membership = await Membership.findById(payment.membershipId);
  if (!membership) {
    throw new ConfirmationError(409, 'The membership for this payment no longer exists');
  }
  if (membership.userId.toString() !== payment.userId.toString()) {
    throw new ConfirmationError(409, 'The payment and membership belong to different users');
  }

  // Replay of an already confirmed Demo payment: re-check only through the shared
  // activation path, which never extends an already Active membership.
  if (payment.status === 'Captured') {
    if (!isDemoPaymentId(payment.demoPaymentId)) {
      throw new ConfirmationError(409, 'The Demo payment record is incomplete');
    }
    const { membership: currentMembership, activated } = await runTransactionCallback(
      async (session) => activateMembership({ payment, durationInMonths, session })
    );
    return { payment, membership: currentMembership, activated };
  }

  if (payment.status === 'Failed') {
    throw new ConfirmationError(409, 'This simulated Demo payment failed and cannot be confirmed');
  }
  if (payment.status !== 'Created' && payment.status !== 'Pending') {
    throw new ConfirmationError(409, 'This Demo payment is no longer payable');
  }

  // Expired checkouts cannot be completed in Demo Mode (there is no external capture to
  // override expiry). The expiry update is repeated before the transaction, and the
  // transaction re-checks the membership so a late race still fails closed.
  await expireStalePendingMemberships({ userId: payment.userId });

  const demoPaymentId = newDemoPaymentId();
  const result = await runTransactionCallback(async (session) => {
    // Re-read the payment inside the transaction: a concurrent confirmation may have won
    // before a retry, in which case this request answers idempotently instead of erroring.
    const currentPayment = await Payment.findById(payment._id).session(session);
    if (!currentPayment) {
      throw new ConfirmationError(404, 'No Demo payment order was found for this order id');
    }
    if (currentPayment.status === 'Captured' && isDemoPaymentId(currentPayment.demoPaymentId)) {
      const { membership: settledMembership, activated } = await activateMembership({
        payment: currentPayment,
        durationInMonths,
        session,
      });
      return { payment: currentPayment, membership: settledMembership, activated };
    }
    if (currentPayment.status === 'Failed') {
      throw new ConfirmationError(409, 'This simulated Demo payment failed and cannot be confirmed');
    }
    if (currentPayment.status !== 'Created' && currentPayment.status !== 'Pending') {
      throw new ConfirmationError(409, 'This Demo payment is no longer payable');
    }

    const currentMembership = await Membership.findById(payment.membershipId).session(session);
    if (!currentMembership) {
      throw new ConfirmationError(409, 'The membership for this payment no longer exists');
    }
    if (currentMembership.userId.toString() !== payment.userId.toString()) {
      throw new ConfirmationError(409, 'The payment and membership belong to different users');
    }
    if (
      currentMembership.status !== 'Pending' ||
      currentMembership.startDate ||
      currentMembership.endDate
    ) {
      if (isClosedPendingMembership(currentMembership)) {
        throw new ConfirmationError(
          410,
          'This pending checkout expired and can no longer be completed'
        );
      }
      throw new ConfirmationError(409, 'This Demo checkout is no longer pending');
    }

    const claimed = await Payment.findOneAndUpdate(
      {
        _id: payment._id,
        provider: 'DEMO',
        simulated: true,
        status: { $in: ['Created', 'Pending'] },
        $or: [{ demoPaymentId: { $exists: false } }, { demoPaymentId: null }],
      },
      { $set: { status: 'Captured', demoPaymentId, confirmedVia: 'demo' } },
      { session, returnDocument: 'after' }
    );

    if (!claimed) {
      // Another concurrent confirmation won the claim. Return the settled state; the
      // shared activation path still guarantees at most one activation.
      const settled = await Payment.findById(payment._id).session(session);
      if (settled && settled.status === 'Captured' && isDemoPaymentId(settled.demoPaymentId)) {
        const { membership: settledMembership, activated } = await activateMembership({
          payment: settled,
          durationInMonths,
          session,
        });
        return { payment: settled, membership: settledMembership, activated };
      }
      throw new ConfirmationError(409, 'This Demo payment is no longer payable');
    }

    const { membership: activatedMembership, activated } = await activateMembership({
      payment: claimed,
      durationInMonths,
      session,
    });
    return { payment: claimed, membership: activatedMembership, activated };
  });

  return result;
};

/** Helper: idempotent session-abort that catches errors gracefully. */
async function endSessionSafely(session) {
  try {
    if (session && session.endSession) await session.endSession();
  } catch (e) {
    // Best-effort cleanup; do not let session errors mask the original error.
  }
}

module.exports = {
  confirmPayment,
  confirmDemoPayment,
  ConfirmationError,
  sameMinorAmount,
  assertCaptured,
  assertConsistent,
};