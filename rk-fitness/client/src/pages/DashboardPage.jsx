import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import Navbar from '../components/common/Navbar.jsx';
import AlertBanner from '../components/common/AlertBanner.jsx';
import Footer from '../components/common/Footer.jsx';
import Button from '../components/common/Button.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import DashboardSection from '../components/dashboard/DashboardSection.jsx';
import MembershipHistorySection from '../components/dashboard/MembershipHistorySection.jsx';
import PaymentHistorySection from '../components/dashboard/PaymentHistorySection.jsx';
import MemberProfileSection from '../components/dashboard/MemberProfileSection.jsx';
import AccountSettingsSection from '../components/dashboard/AccountSettingsSection.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { getMyMembership } from '../services/membershipService.js';
import { formatDate } from '../utils/formatters.js';

const STATUS_VARIANT = {
  Active: 'primary',
  Pending: 'muted',
  Expired: 'muted',
  Cancelled: 'muted',
};

function MembershipSummary() {
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    getMyMembership()
      .then((data) => {
        if (!cancelled) setOverview(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div
        className="bg-surface-container border border-outline rounded-lg p-gutter-xl h-48 animate-pulse"
        aria-busy="true"
      />
    );
  }

  if (error) {
    return (
      <div className="bg-surface-container border border-primary rounded-lg p-gutter-xl" role="alert">
        <p className="text-body-md text-on-surface">{error}</p>
        <div className="pt-gutter-md">
          <Button to="/plans" variant="card">
            Browse Plans
          </Button>
        </div>
      </div>
    );
  }

  // `membership` is the primary current/pending/expired record. A future paid renewal is
  // listed separately: it is a real purchase, but it is not today's membership.
  const membership = overview?.membership || null;
  const scheduled = overview?.scheduled || [];
  const pending = overview?.pending || null;

  if (!membership && scheduled.length === 0) {
    return (
      <div className="bg-surface-container border border-outline rounded-lg p-gutter-xl">
        <p className="text-label-sm uppercase tracking-widest text-primary">No Membership</p>
        <p className="text-body-md text-on-surface-variant pt-gutter-xs">
          You do not have an active membership yet.
        </p>
        <div className="pt-gutter-md">
          <Button to="/plans" variant="primary">
            Choose a Plan
          </Button>
        </div>
      </div>
    );
  }

  const isPending = membership?.status === 'Pending';
  const isActive = membership?.status === 'Active';

  return (
    <div className="flex flex-col gap-gutter-lg">
      {membership ? (
        <div className="bg-surface-container border border-outline rounded-lg p-gutter-xl flex flex-col gap-gutter-lg">
          <div className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-headline text-headline-md uppercase text-on-surface">
              {membership.plan?.name || 'Membership'}
            </h2>
            <StatusBadge variant={STATUS_VARIANT[membership.status] || 'muted'}>
              {membership.status}
            </StatusBadge>
          </div>

          {isPending ? (
            <p className="text-body-md text-on-surface-variant">
              Your purchase is recorded and awaiting payment. Your membership starts once payment is
              verified.
            </p>
          ) : (
            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md border-t border-outline pt-gutter-md">
              <div>
                <dt className="text-label-sm uppercase tracking-widest text-on-surface-variant">
                  Start Date
                </dt>
                <dd className="font-mono text-mono-lg text-on-surface tabular-nums">
                  {formatDate(membership.startDate)}
                </dd>
              </div>
              <div>
                <dt className="text-label-sm uppercase tracking-widest text-on-surface-variant">
                  Expiry Date
                </dt>
                <dd className="font-mono text-mono-lg text-on-surface tabular-nums">
                  {formatDate(membership.endDate)}
                </dd>
              </div>
              <div>
                <dt className="text-label-sm uppercase tracking-widest text-on-surface-variant">
                  Days Remaining
                </dt>
                <dd className="font-mono text-mono-lg text-on-surface tabular-nums">
                  {isActive ? membership.remainingDays : 0}
                </dd>
              </div>
            </dl>
          )}

          {pending && pending.id !== membership.id ? (
            <div className="border-t border-outline pt-gutter-md">
              <p className="text-body-md text-on-surface-variant">
                You also have an unpaid renewal checkout awaiting payment.
              </p>
              <div className="pt-gutter-sm">
                <Button to="/plans" variant="card" size="sm">
                  Review Pending Purchase
                </Button>
              </div>
            </div>
          ) : null}

          {isPending ? (
            <div>
              <Button to="/plans" variant="card">
                Browse Plans
              </Button>
            </div>
          ) : (
            <div>
              <Button to="/plans" variant="primary">
                Renew Membership
              </Button>
            </div>
          )}
        </div>
      ) : null}

      {scheduled.length > 0 ? (
        <div className="bg-surface-container border border-outline rounded-lg p-gutter-xl flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-sm">
            <h3 className="font-headline text-headline-sm uppercase text-on-surface">
              {scheduled.length === 1 ? 'Scheduled Renewal' : 'Scheduled Renewals'}
            </h3>
            <StatusBadge variant="primary">Scheduled</StatusBadge>
          </div>
          <ul className="flex flex-col gap-gutter-sm border-t border-outline pt-gutter-md">
            {scheduled.map((renewal) => (
              <li
                key={renewal.id}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-xs"
              >
                <span className="text-body-md text-on-surface">
                  {renewal.plan?.name || 'Membership'}
                </span>
                <span className="font-mono text-mono-md text-on-surface-variant tabular-nums flex flex-wrap gap-x-gutter-xs">
                  <span>{formatDate(renewal.startDate)}</span>
                  <span aria-hidden="true">–</span>
                  <span>{formatDate(renewal.endDate)}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="text-body-sm text-on-surface-variant">
            Starts after your current term ends. It does not change today&apos;s membership.
          </p>
          {!membership ? (
            <div>
              <Button to="/plans" variant="primary">
                Renew Membership
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function DashboardPage() {
  const { user, refreshUser } = useAuth();
  const location = useLocation();
  const [profile, setProfile] = useState(user);
  const [routeNoticeDismissed, setRouteNoticeDismissed] = useState(false);
  const routeNotice = typeof location.state?.notice === 'string' ? location.state.notice : '';

  useEffect(() => {
    setProfile(user);
  }, [user]);

  const handleProfileSaved = useCallback(
    (updatedUser) => {
      // updateProfileRequest already resolves to the user object; consume it directly.
      setProfile((previous) => ({ ...(previous || {}), ...updatedUser }));

      // Keep the shared auth context in sync for the greeting and checkout prefill.
      // A refresh failure must not turn a successful save into an error.
      if (typeof refreshUser === 'function') {
        refreshUser().catch(() => {});
      }
    },
    [refreshUser]
  );

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col">
      <Navbar />
      <main className="flex-1 py-section">
        <div className="max-w-5xl mx-auto px-gutter-md md:px-page-margin flex flex-col gap-gutter-xl">
          {routeNotice && !routeNoticeDismissed ? (
            <AlertBanner
              variant="info"
              message={routeNotice}
              onClose={() => setRouteNoticeDismissed(true)}
            />
          ) : null}
          <div className="flex flex-col gap-gutter-sm">
            <span className="text-label-sm uppercase tracking-widest text-primary">
              Member Portal
            </span>
            <h1 className="font-headline text-display-lg-mobile md:text-display-lg uppercase text-on-surface">
              Welcome, {profile?.name || 'Athlete'}
            </h1>
          </div>

          <section className="flex flex-col gap-gutter-md">
            <h2 className="text-label-sm uppercase tracking-widest text-on-surface-variant">
              My Membership
            </h2>
            <MembershipSummary />
          </section>

          <DashboardSection id="membership-history" title="Membership History">
            <MembershipHistorySection />
          </DashboardSection>

          <DashboardSection id="payments" title="Payment History">
            <PaymentHistorySection />
          </DashboardSection>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg items-start">
            <DashboardSection id="profile" title="Member Profile">
              <MemberProfileSection profile={profile} />
            </DashboardSection>

            <DashboardSection id="settings" title="Account Settings">
              <AccountSettingsSection profile={profile} onSaved={handleProfileSaved} />
            </DashboardSection>
          </div>
        </div>
      </main>
      <Footer compact />
    </div>
  );
}

export default DashboardPage;
