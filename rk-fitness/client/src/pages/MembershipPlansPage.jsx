import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Navbar from '../components/common/Navbar.jsx';
import Footer from '../components/common/Footer.jsx';
import PlanCard from '../components/common/PlanCard.jsx';
import Button from '../components/common/Button.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { getPlans } from '../services/planService.js';
import {
  createOrder,
  verifyPayment,
  confirmDemoPayment,
  failDemoPayment,
  getPendingCheckout,
  cancelPendingCheckout,
} from '../services/paymentService.js';
import { openCheckout } from '../utils/razorpayCheckout.js';
import { formatPaymentAmount } from '../utils/formatters.js';

// Provider selection is server-side. Legacy/mocked orders without markers are Razorpay.
const isDemoOrder = (order) => order?.provider === 'DEMO' || order?.simulated === true;
const isDemoCheckout = (checkout) =>
  checkout?.provider === 'DEMO' ||
  checkout?.simulated === true ||
  isDemoOrder(checkout?.order);

const TRUST_HIGHLIGHTS = [
  {
    icon: 'verified',
    title: 'Zero Hidden Fees',
    description: 'Transparent INR pricing with instant digital receipts.',
  },
  {
    icon: 'ac_unit',
    title: 'Flexible Freeze',
    description: 'Pause your plan when travelling on 6 & 12 month tiers.',
  },
  {
    icon: 'workspace_premium',
    title: 'Certified Coaches',
    description: 'Floor guidance included on every training shift.',
  },
];

function MembershipPlansPage() {
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuth();

  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [pendingCheckout, setPendingCheckout] = useState(null);
  const [submittingId, setSubmittingId] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  // Kept so a failed confirmation can be retried with the SAME payment, never a new one.
  const [unverifiedPayment, setUnverifiedPayment] = useState(null);
  const [verifiedMembership, setVerifiedMembership] = useState(null);
  // Demo Mode runs completely in-page: no Razorpay script, window or ids are touched.
  const [demoCheckout, setDemoCheckout] = useState(null);
  const [demoAction, setDemoAction] = useState(null);
  const verifyingRef = useRef(false);
  const demoBusyRef = useRef(false);

  const confirmPaymentDetails = useCallback(async ({ planName, order, payment }) => {
    if (verifyingRef.current) return;
    verifyingRef.current = true;
    setNotice('Confirming your payment with our server. Please keep this page open.');
    try {
      const verified = await verifyPayment({
        razorpayOrderId: payment?.razorpay_order_id || order.id,
        razorpayPaymentId: payment?.razorpay_payment_id,
        razorpaySignature: payment?.razorpay_signature,
      });
      if (verified?.membership?.status === 'Active') {
        setNotice(
          verified.activated === true
            ? `Payment confirmed. Your ${planName} membership is now active.`
            : `Payment confirmed. Your ${planName} membership is already active.`
        );
        setActionError('');
        setVerifiedMembership(verified.membership);
        setUnverifiedPayment(null);
        setPendingCheckout(null);
      } else {
        setNotice('');
        setActionError(
          'Your payment was received but the membership is not active yet. Do not pay again — please contact support with your payment ID.'
        );
      }
    } catch (error) {
      setNotice('');
      setActionError(
        error.status === 400 || error.status === 404 || error.status === 409 || error.status === 502
          ? `${error.message} Do not pay again — please contact support with your payment ID if this continues.`
          : 'We could not confirm the payment with our server. Your payment details are kept on this page — use "Retry confirmation" instead of paying again.'
      );
    } finally {
      verifyingRef.current = false;
    }
  }, []);

  const retryConfirmation = () => {
    if (!unverifiedPayment || verifyingRef.current) return;
    setActionError('');
    confirmPaymentDetails(unverifiedPayment);
  };

  // Checkout's callback is not proof of payment, so every close/failure path keeps the
  // pending checkout visible and leaves confirmation to the server.
  const finishCheckout = async ({ planName, order, result }) => {
    if (result.status === 'submitted') {
      const kept = { planName, order, payment: result.payment };
      setUnverifiedPayment(kept);
      await confirmPaymentDetails(kept);
    } else if (result.status === 'failed') {
      const reason = result.error?.description;
      setActionError(
        reason
          ? `Payment failed: ${reason}. No membership was activated.`
          : 'Payment failed. No membership was activated. Please try again.'
      );
    } else {
      setActionError(
        `Checkout was closed before payment. Your ${planName} purchase is still pending and can be completed from this page.`
      );
    }
  };

  const loadPlans = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      setPlans(await getPlans());
    } catch (error) {
      setLoadError(error.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  const refreshPendingCheckout = useCallback(async () => {
    if (!isAuthenticated) {
      setPendingCheckout(null);
      return null;
    }
    try {
      const pending = await getPendingCheckout();
      setPendingCheckout(pending);
      return pending;
    } catch {
      // The page still works without the resume banner; the server enforces all policy.
      return null;
    }
  }, [isAuthenticated]);

  // A member can have only one unpaid purchase; surface the server's resume view.
  useEffect(() => {
    refreshPendingCheckout();
  }, [refreshPendingCheckout]);

  // Demo Mode confirmation: the server owns the transition. The request names only the
  // synthetic order id; activation is claimed only when the server returns an Active
  // membership with explicit Demo/simulated markers.
  const handleDemoConfirm = async () => {
    if (!demoCheckout || verifyingRef.current || demoBusyRef.current) return;
    verifyingRef.current = true;
    setDemoAction('confirm');
    setNotice('Confirming your simulated Demo payment with our server...');
    setActionError('');
    try {
      const confirmed = await confirmDemoPayment(demoCheckout.order.id);
      if (
        confirmed?.membership?.status === 'Active' &&
        confirmed?.provider === 'DEMO' &&
        confirmed?.simulated === true
      ) {
        setNotice(
          confirmed.activated === true
            ? `Simulated Demo payment confirmed. Your ${demoCheckout.planName} membership is now active. No real money was charged.`
            : `This simulated Demo payment was already confirmed. Your ${demoCheckout.planName} membership is active. No real money was charged.`
        );
        setVerifiedMembership({ ...confirmed.membership, simulated: true });
        setDemoCheckout(null);
        setPendingCheckout(null);
      } else if (confirmed?.membership?.status === 'Active') {
        // Missing Demo markers: never present the outcome as a simulated success.
        setNotice('');
        setActionError(
          'The server response could not be verified as a simulated Demo payment. Refresh your membership status before trying again.'
        );
        await refreshPendingCheckout();
      } else {
        setNotice('');
        setActionError(
          'The simulated payment was recorded but your membership is not active yet. Do not pay again — refresh the status or contact support.'
        );
        await refreshPendingCheckout();
      }
    } catch (error) {
      setNotice('');
      const closed =
        error.status === 404 || error.status === 409 || error.status === 410;
      setActionError(
        `${error.message}${
          closed
            ? ''
            : ' The simulated checkout is still pending; try the simulated confirmation again.'
        } No real money was charged.`
      );
      if (closed) setDemoCheckout(null);
      await refreshPendingCheckout();
    } finally {
      verifyingRef.current = false;
      setDemoAction(null);
    }
  };

  // Demo Mode failure simulation: server marks the simulated payment Failed and frees
  // the pending slot. No membership is activated.
  const handleDemoFail = async () => {
    if (!demoCheckout || verifyingRef.current || demoBusyRef.current) return;
    demoBusyRef.current = true;
    setDemoAction('fail');
    setNotice('');
    setActionError('');
    try {
      await failDemoPayment(demoCheckout.order.id);
      setDemoCheckout(null);
      setPendingCheckout(null);
      setVerifiedMembership(null);
      setActionError(
        'Simulated Demo payment failed. No membership was activated and no real money was charged. You can choose a plan to start a new simulated checkout.'
      );
      await refreshPendingCheckout();
    } catch (error) {
      setActionError(`${error.message} No real money was charged.`);
      if (error.status === 404 || error.status === 409 || error.status === 410) {
        setDemoCheckout(null);
      }
      await refreshPendingCheckout();
    } finally {
      demoBusyRef.current = false;
      setDemoAction(null);
    }
  };

  const handleSelect = async (plan) => {
    setNotice('');
    setActionError('');
    setVerifiedMembership(null);

    if (!isAuthenticated) {
      navigate('/login', { state: { selectedPlanId: plan.id } });
      return;
    }

    // Guard against a second submission from a double click or the modal being reopened.
    if (submittingId) return;
    if (pendingCheckout || unverifiedPayment || demoCheckout) {
      setActionError('You already have a pending purchase. Complete it or cancel it below.');
      return;
    }
    setSubmittingId(plan.id);
    try {
      const order = await createOrder(plan.id);

      // Keep the resume data locally for the modal's closed/failed paths; the server
      // remains the source of truth and /payments/pending can rebuild this later.
      setPendingCheckout({
        membershipId: order.membershipId,
        status: 'Pending',
        plan: { name: plan.name },
        provider: order.provider,
        simulated: order.simulated,
        canResume: true,
        order,
      });

      if (isDemoOrder(order)) {
        // Demo Mode never opens Razorpay Checkout; the server-selected provider decides.
        setDemoCheckout({ planName: plan.name, order });
        return;
      }

      const result = await openCheckout({
        order,
        prefill: { name: user?.name || '', email: user?.email || '', contact: user?.phone || '' },
      });
      await finishCheckout({ planName: plan.name, order, result });
      // Replace the local resume view with the server's (expiry time, latest payment state).
      if (result.status !== 'submitted') await refreshPendingCheckout();
    } catch (error) {
      setActionError(error.message);
      // A 409 or an already-expired checkout is repaired by the server's own view.
      await refreshPendingCheckout();
    } finally {
      setSubmittingId(null);
    }
  };

  const resumePendingCheckout = async () => {
    if (!pendingCheckout || cancelling) return;
    if (!pendingCheckout.canResume || !pendingCheckout.order) {
      setActionError('This pending checkout cannot be resumed. Cancel it to start a new purchase.');
      await refreshPendingCheckout();
      return;
    }
    if (submittingId) return;

    setNotice('');
    setActionError('');
    if (isDemoCheckout(pendingCheckout)) {
      setDemoCheckout({
        planName: pendingCheckout.plan?.name || pendingCheckout.order.planName || 'membership',
        order: pendingCheckout.order,
      });
      return;
    }
    setSubmittingId('resume');
    try {
      const result = await openCheckout({
        order: pendingCheckout.order,
        prefill: { name: user?.name || '', email: user?.email || '', contact: user?.phone || '' },
      });
      await finishCheckout({
        planName: pendingCheckout.plan?.name || pendingCheckout.order.planName || 'membership',
        order: pendingCheckout.order,
        result,
      });
      // A dismissal may hide that the checkout crossed its 30-minute window.
      if (result.status !== 'submitted') await refreshPendingCheckout();
    } catch (error) {
      setActionError(error.message);
    } finally {
      setSubmittingId(null);
    }
  };

  const cancelPending = async () => {
    if (!pendingCheckout?.membershipId || cancelling || submittingId) return;
    const wasDemo = isDemoCheckout(pendingCheckout);
    setNotice('');
    setActionError('');
    setCancelling(true);
    try {
      const response = await cancelPendingCheckout(pendingCheckout.membershipId);
      setPendingCheckout(null);
      setDemoCheckout(null);
      if (unverifiedPayment) {
        // The checkout is closed, but a payment attempt may still be confirmed later.
        setActionError(
          'Pending checkout cancelled. If you already completed a payment, retry its confirmation below — do not pay again.'
        );
      } else if (wasDemo) {
        setNotice(
          response.alreadyClosed
            ? 'This simulated Demo checkout was already closed.'
            : 'Simulated Demo checkout cancelled. No membership was activated and no real money was charged.'
        );
      } else {
        setNotice(
          response.alreadyClosed
            ? 'This pending checkout was already closed.'
            : 'Pending checkout cancelled.'
        );
      }
    } catch (error) {
      if (error.code === 'PENDING_PURCHASE_EXPIRED' || error.status === 410) {
        setPendingCheckout(null);
        setDemoCheckout(null);
        if (unverifiedPayment) {
          setActionError(
            'This checkout expired. If you completed a payment, retry its confirmation below — do not pay again.'
          );
        } else if (wasDemo) {
          setNotice(
            'This simulated Demo checkout expired. No membership was activated and no real money was charged.'
          );
        } else {
          setNotice(
            'This pending checkout expired. If you completed a payment, it will still be confirmed automatically.'
          );
        }
      } else if (error.code === 'PAYMENT_ALREADY_CAPTURED') {
        setActionError(
          wasDemo
            ? 'This simulated Demo payment was already completed and cannot be cancelled. Check your membership status.'
            : 'This purchase has already been paid and cannot be cancelled. Check your dashboard for its status.'
        );
        const pending = await refreshPendingCheckout();
        if (!pending) setDemoCheckout(null);
      } else {
        setActionError(error.message);
      }
    } finally {
      setCancelling(false);
    }
  };

  const pendingIsDemo = isDemoCheckout(pendingCheckout);

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col">
      <Navbar />
      <main className="flex-1 py-section">
        <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin flex flex-col gap-gutter-xl">
          <div className="max-w-2xl flex flex-col gap-gutter-md">
            <span className="text-label-sm uppercase tracking-widest text-primary">
              RK FITNESS Memberships
            </span>
            <h1 className="font-headline text-display-xl-mobile md:text-display-xl text-on-surface uppercase text-balance">
              CHOOSE YOUR TRAINING COMMITMENT.
            </h1>
            <p className="text-body-lg text-on-surface-variant text-pretty">
              Every tier includes full access to our 18,000 sq ft performance floor, calibrated
              strength equipment, and certified floor coaches. No hidden joining fees.
            </p>
          </div>

          {notice ? (
            <div className="border border-primary bg-surface-container rounded-lg p-gutter-lg" role="status">
              <p className="text-body-md text-on-surface">{notice}</p>
              <div className="pt-gutter-md">
                <Button to="/dashboard" variant="card">
                  View My Membership
                </Button>
              </div>
            </div>
          ) : null}

          {actionError ? (
            <div className="border border-primary bg-surface-container rounded-lg p-gutter-lg" role="alert">
              <p className="text-body-md text-primary">{actionError}</p>
              {unverifiedPayment ? (
                <div className="pt-gutter-md">
                  <Button variant="card" onClick={retryConfirmation}>
                    Retry confirmation
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}

          {verifiedMembership ? (
            <div className="border border-primary bg-surface-container rounded-lg p-gutter-lg" role="status">
              <p className="text-label-sm uppercase tracking-widest text-primary">
                {verifiedMembership.simulated ? 'Simulated Demo Membership Active' : 'Membership Active'}
              </p>
              {verifiedMembership.simulated ? (
                <p className="text-body-md text-on-surface-variant pt-gutter-xs">
                  Activated by a simulated Demo payment. No real money was charged.
                </p>
              ) : null}
              <div className="pt-gutter-md">
                <Button to="/dashboard" variant="card">
                  View My Membership
                </Button>
              </div>
            </div>
          ) : null}

          {pendingCheckout && !verifiedMembership && !demoCheckout ? (
            <div className="border border-outline bg-surface-container rounded-lg p-gutter-lg" role="status">
              <p className="text-label-sm uppercase tracking-widest text-primary">
                {pendingIsDemo ? 'Simulated Demo Payment Pending' : 'Payment Pending'}
              </p>
              <p className="text-body-md text-on-surface-variant pt-gutter-xs">
                {pendingIsDemo ? (
                  <>
                    You have a pending simulated Demo checkout for{' '}
                    {pendingCheckout.plan?.name || 'membership'}. No real money is involved and no
                    Razorpay checkout is used.{' '}
                    {pendingCheckout.canResume
                      ? 'The server activates the membership only after you confirm the simulated Demo payment. Only one pending purchase is allowed at a time.'
                      : 'This simulated checkout is being confirmed. Refresh the status in a moment.'}
                  </>
                ) : (
                  <>
                    You have a pending {pendingCheckout.plan?.name || 'membership'} purchase.{' '}
                    {pendingCheckout.canResume
                      ? 'It activates only after payment is verified. Only one pending purchase is allowed at a time.'
                      : 'A payment for this checkout is being confirmed. Do not pay again; refresh the status in a moment.'}
                  </>
                )}
              </p>
              {pendingCheckout.canResume && pendingCheckout.expiresAt ? (
                <p className="text-body-sm text-on-surface-variant pt-gutter-xs">
                  Complete it before{' '}
                  {new Date(pendingCheckout.expiresAt).toLocaleTimeString('en-IN', {
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                  . After that the {pendingIsDemo ? 'simulated checkout' : 'checkout'} expires and you
                  can start a new purchase.
                </p>
              ) : null}
              <div className="flex flex-wrap gap-gutter-md pt-gutter-md">
                {pendingCheckout.canResume && pendingCheckout.order ? (
                  <Button onClick={resumePendingCheckout} disabled={Boolean(submittingId) || cancelling}>
                    {pendingIsDemo
                      ? 'Open Demo checkout'
                      : submittingId === 'resume'
                        ? 'Opening payment...'
                        : 'Complete payment'}
                  </Button>
                ) : (
                  <Button variant="card" onClick={refreshPendingCheckout}>
                    Refresh status
                  </Button>
                )}
                {pendingCheckout.canResume ? (
                  <Button variant="card" onClick={cancelPending} disabled={cancelling || Boolean(submittingId)}>
                    {cancelling
                      ? 'Cancelling...'
                      : pendingIsDemo
                        ? 'Cancel Demo checkout'
                        : 'Cancel pending purchase'}
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}

          {demoCheckout ? (
            <section
              aria-label="Simulated Demo Checkout"
              className="border border-primary bg-surface-container rounded-lg p-gutter-lg flex flex-col gap-gutter-md"
            >
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <StatusBadge variant="warning">Demo Mode · Simulated</StatusBadge>
                <span className="text-label-sm uppercase tracking-wider text-on-surface-variant">
                  No real money
                </span>
              </div>
              <div>
                <h2 className="font-headline text-headline-md text-on-surface uppercase">
                  Simulated Demo Checkout
                </h2>
                <p className="text-body-md text-on-surface-variant pt-gutter-xs">
                  {demoCheckout.planName} ·{' '}
                  {formatPaymentAmount(
                    demoCheckout.order.amount,
                    demoCheckout.order.currency || 'INR'
                  )}
                </p>
              </div>
              <p className="text-body-md text-on-surface-variant">
                This is a Demo Mode simulation. No Razorpay window opens and no real payment is
                processed. Confirming here sends only the server-created synthetic order ID to our
                server, which records a synthetic Demo payment ID and activates your membership.
                Simulating a failure records a failed simulated attempt and activates nothing.
              </p>
              <p className="text-body-sm text-on-surface-variant">
                Synthetic order ID:{' '}
                <span className="font-mono break-all text-on-surface">{demoCheckout.order.id}</span>
              </p>
              <div className="flex flex-wrap gap-gutter-md">
                <Button
                  onClick={handleDemoConfirm}
                  disabled={Boolean(demoAction) || cancelling}
                >
                  {demoAction === 'confirm'
                    ? 'Confirming simulated payment...'
                    : 'Confirm simulated payment'}
                </Button>
                <Button
                  variant="card"
                  onClick={handleDemoFail}
                  disabled={Boolean(demoAction) || cancelling}
                >
                  {demoAction === 'fail' ? 'Simulating failure...' : 'Simulate failed payment'}
                </Button>
                <Button
                  variant="card"
                  onClick={cancelPending}
                  disabled={Boolean(demoAction) || cancelling}
                >
                  {cancelling ? 'Cancelling...' : 'Cancel Demo checkout'}
                </Button>
              </div>
            </section>
          ) : null}

          {loading ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-lg" aria-busy="true">
              {[0, 1, 2].map((key) => (
                <div
                  key={key}
                  className="bg-surface-container border border-outline rounded-lg p-gutter-xl h-96 animate-pulse"
                />
              ))}
            </div>
          ) : loadError ? (
            <div className="border border-primary bg-surface-container rounded-lg p-gutter-xl" role="alert">
              <p className="text-body-md text-on-surface">{loadError}</p>
              <div className="pt-gutter-md">
                <Button variant="card" onClick={loadPlans}>
                  Retry
                </Button>
              </div>
            </div>
          ) : plans.length === 0 ? (
            <p className="text-body-lg text-on-surface-variant">
              No membership plans are available right now. Please check back shortly.
            </p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-lg items-stretch">
              {plans.map((plan) => (
                <PlanCard
                  key={plan.id}
                  plan={plan}
                  variant="full"
                  ctaLabel={
                    submittingId === plan.id
                      ? 'Opening payment...'
                      : submittingId
                        ? 'Please wait...'
                        : demoCheckout || pendingCheckout
                          ? pendingIsDemo || demoCheckout
                            ? 'Demo payment pending'
                            : 'Payment pending'
                          : unverifiedPayment
                            ? 'Payment pending'
                            : 'Choose Plan'
                  }
                  onSelect={
                    submittingId || pendingCheckout || unverifiedPayment || demoCheckout
                      ? undefined
                      : handleSelect
                  }
                />
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg bg-surface-container border border-outline rounded-lg p-gutter-xl">
            {TRUST_HIGHLIGHTS.map((item) => (
              <div key={item.title} className="flex items-center gap-gutter-md">
                <span
                  className="material-symbols-outlined text-primary text-headline-md shrink-0"
                  aria-hidden="true"
                >
                  {item.icon}
                </span>
                <div>
                  <p className="text-title-md text-on-surface">{item.title}</p>
                  <p className="text-body-md text-on-surface-variant">{item.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </main>
      <Footer compact />
    </div>
  );
}

export default MembershipPlansPage;
