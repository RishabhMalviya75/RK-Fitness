import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Navbar from '../components/common/Navbar.jsx';
import Footer from '../components/common/Footer.jsx';
import PlanCard from '../components/common/PlanCard.jsx';
import Button from '../components/common/Button.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { getPlans } from '../services/planService.js';
import { getMyMembership } from '../services/membershipService.js';
import { createOrder, verifyPayment } from '../services/paymentService.js';
import { openCheckout } from '../utils/razorpayCheckout.js';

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
  const [pendingPlan, setPendingPlan] = useState(null);
  const [submittingId, setSubmittingId] = useState(null);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  // Kept so a failed confirmation can be retried with the SAME payment, never a new one.
  const [unverifiedPayment, setUnverifiedPayment] = useState(null);
  const [verifiedMembership, setVerifiedMembership] = useState(null);
  const verifyingRef = useRef(false);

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
        setPendingPlan(null);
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

  // A member can only have one unpaid purchase at a time; surface it on the page.
  useEffect(() => {
    if (!isAuthenticated) {
      setPendingPlan(null);
      return;
    }
    let cancelled = false;
    getMyMembership()
      .then((membership) => {
        if (!cancelled && membership?.status === 'Pending') setPendingPlan(membership);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  const handleSelect = async (plan) => {
    setNotice('');
    setActionError('');

    if (!isAuthenticated) {
      navigate('/login', { state: { selectedPlanId: plan.id } });
      return;
    }

    // Guard against a second submission from a double click or the modal being reopened.
    if (submittingId) return;
    setSubmittingId(plan.id);
    try {
      const order = await createOrder(plan.id);

      const result = await openCheckout({
        order,
        prefill: { name: user?.name || '', email: user?.email || '', contact: user?.phone || '' },
      });

      setPendingPlan({
        plan: { name: plan.name },
        status: 'Pending',
        membershipId: order.membershipId,
      });

      if (result.status === 'submitted') {
        // Checkout's callback is not proof of payment. Only the server's answer may claim
        // activation, and the details are kept so a retry reuses them instead of paying again.
        const kept = { planName: plan.name, order, payment: result.payment };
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
          `Checkout was closed before payment. Your ${plan.name} purchase is still pending and can be completed from this page.`
        );
      }
    } catch (error) {
      setActionError(error.message);
    } finally {
      setSubmittingId(null);
    }
  };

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
              <p className="text-label-sm uppercase tracking-widest text-primary">Membership Active</p>
              <div className="pt-gutter-md">
                <Button to="/dashboard" variant="card">
                  View My Membership
                </Button>
              </div>
            </div>
          ) : null}

          {pendingPlan && !verifiedMembership ? (
            <div className="border border-outline bg-surface-container rounded-lg p-gutter-lg" role="status">
              <p className="text-label-sm uppercase tracking-widest text-primary">Payment Pending</p>
              <p className="text-body-md text-on-surface-variant pt-gutter-xs">
                You have a pending {pendingPlan.plan?.name || ''} purchase. It activates after
                payment is verified. Only one pending purchase is allowed at a time.
              </p>
            </div>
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
                        : pendingPlan || unverifiedPayment
                          ? 'Payment pending'
                          : 'Choose Plan'
                  }
                  onSelect={submittingId ? undefined : handleSelect}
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
