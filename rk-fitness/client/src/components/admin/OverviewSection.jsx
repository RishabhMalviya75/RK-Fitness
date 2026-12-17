import { useCallback, useEffect, useState } from 'react';
import { getAdminDashboard } from '../../services/adminService.js';
import { formatDate, formatPaymentAmount } from '../../utils/formatters.js';
import StatusBadge from '../common/StatusBadge.jsx';
import StatCard from './StatCard.jsx';
import RevenueChart from './RevenueChart.jsx';
import PlanDistributionChart from './PlanDistributionChart.jsx';
import { ErrorState, LoadingState } from './AdminStateViews.jsx';

const MEMBERSHIP_BADGE = {
  Active: 'success',
  Scheduled: 'primary',
  Pending: 'warning',
  Expired: 'error',
};

function OverviewSection() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async (signal) => {
    setLoading(true);
    setError('');
    try {
      const response = await getAdminDashboard({ signal });
      setData(response);
    } catch (err) {
      if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
      setError(err.message);
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadDashboard(controller.signal);
    return () => controller.abort();
  }, [loadDashboard]);

  if (loading) {
    return <LoadingState label="Loading dashboard metrics..." />;
  }

  if (error) {
    return <ErrorState message={error} onRetry={() => loadDashboard()} />;
  }

  const metrics = data?.metrics || {};
  const currency = metrics.currency || 'INR';
  const recentRegistrations = data?.recentRegistrations || [];
  const recentTransactions = data?.recentTransactions || [];
  const hasProviderBreakdown =
    Object.prototype.hasOwnProperty.call(metrics, 'simulatedCapturedPayments') ||
    Object.prototype.hasOwnProperty.call(metrics, 'simulatedGrossCapturedRevenue');
  const capturedPayments = metrics.capturedPayments ?? 0;
  const grossCapturedRevenue = metrics.grossCapturedRevenue ?? 0;
  const simulatedCapturedPayments = hasProviderBreakdown
    ? metrics.simulatedCapturedPayments ?? 0
    : 0;
  const simulatedGrossCapturedRevenue = hasProviderBreakdown
    ? metrics.simulatedGrossCapturedRevenue ?? 0
    : 0;
  const nonSimulatedCapturedPayments = Math.max(
    capturedPayments - simulatedCapturedPayments,
    0
  );
  const nonSimulatedGrossCapturedRevenue = Math.max(
    grossCapturedRevenue - simulatedGrossCapturedRevenue,
    0
  );

  return (
    <div className="flex flex-col gap-gutter-xl">
      <section aria-label="Key Performance Metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-gutter-lg">
        <StatCard
          label="Total Members"
          value={metrics.totalMembers ?? 0}
          icon="groups"
          helper="Registered member accounts"
        />
        <StatCard
          label="Active Members"
          value={metrics.activeMembers ?? 0}
          icon="verified_user"
          accent="success"
          helper="Current active memberships"
        />
        <StatCard
          label="Pending Memberships"
          value={metrics.pendingMemberships ?? 0}
          icon="hourglass_top"
          accent="warning"
          helper="Awaiting verified payment"
        />
        <StatCard
          label="Expired Memberships"
          value={metrics.expiredMemberships ?? 0}
          icon="person_off"
          accent="error"
          helper="Ended terms"
        />
        <StatCard
          label="Captured Payments"
          value={capturedPayments}
          icon="receipt_long"
          helper={
            hasProviderBreakdown
              ? 'Verified payments; includes simulated Demo subset'
              : 'Verified successful payments'
          }
        />
        <StatCard
          label="Gross Captured Revenue"
          value={formatPaymentAmount(grossCapturedRevenue, currency)}
          icon="currency_rupee"
          accent="primary"
          helper={
            hasProviderBreakdown
              ? 'Captured sum; includes simulated Demo subset'
              : 'Sum of Captured payments'
          }
        />
      </section>

      {hasProviderBreakdown ? (
        <section
          aria-label="Payment Provider Breakdown"
          className="bg-surface-container border border-primary rounded-lg p-gutter-lg flex flex-col gap-gutter-md"
        >
          <div>
            <p className="text-label-sm uppercase tracking-widest text-primary">
              Payment Provider Breakdown
            </p>
            <p className="text-body-md text-on-surface-variant pt-gutter-xs">
              Main captured totals above include both providers. This split reconciles those same
              Captured records: Demo Mode rows are simulated and never represent real money.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md">
            <StatCard
              label="Razorpay Non-Simulated Captured"
              value={nonSimulatedCapturedPayments}
              icon="credit_card"
              helper="Part of Captured Payments"
            />
            <StatCard
              label="Simulated Demo Captured"
              value={simulatedCapturedPayments}
              icon="science"
              accent="warning"
              helper="Part of Captured Payments; no real money"
            />
            <StatCard
              label="Razorpay Non-Simulated Revenue"
              value={formatPaymentAmount(nonSimulatedGrossCapturedRevenue, currency)}
              icon="payments"
              accent="primary"
              helper="Part of Gross Captured Revenue"
            />
            <StatCard
              label="Simulated Demo Revenue"
              value={formatPaymentAmount(simulatedGrossCapturedRevenue, currency)}
              icon="science"
              accent="warning"
              helper="Part of Gross Captured Revenue; simulated only"
            />
          </div>
        </section>
      ) : null}

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
        <RevenueChart revenueTrend={data?.revenueTrend} currency={currency} />
        <PlanDistributionChart
          planDistribution={data?.planDistribution}
          activeMembers={metrics.activeMembers ?? 0}
        />
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg items-stretch">
        <article className="bg-surface-container border border-outline rounded-lg p-gutter-lg flex flex-col gap-gutter-md">
          <h2 className="font-headline text-headline-md text-on-surface uppercase">
            Recent Registrations
          </h2>
          {recentRegistrations.length === 0 ? (
            <p className="text-body-md text-on-surface-variant py-gutter-md">
              No member registrations recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-outline">
              {recentRegistrations.map((item) => (
                <div key={item.id} className="py-3 flex items-center justify-between gap-gutter-sm">
                  <div className="min-w-0">
                    <p className="text-title-md text-on-surface truncate">{item.name}</p>
                    <p className="text-label-sm text-on-surface-variant truncate">
                      {item.membership?.planName || 'No membership'} · {formatDate(item.createdAt)}
                    </p>
                  </div>
                  {item.membership?.status ? (
                    <StatusBadge variant={MEMBERSHIP_BADGE[item.membership.status] || 'neutral'}>
                      {item.membership.status}
                    </StatusBadge>
                  ) : (
                    <StatusBadge variant="neutral">None</StatusBadge>
                  )}
                </div>
              ))}
            </div>
          )}
        </article>

        <article className="bg-surface-container border border-outline rounded-lg p-gutter-lg flex flex-col gap-gutter-md">
          <h2 className="font-headline text-headline-md text-on-surface uppercase">
            Recent Transactions
          </h2>
          {recentTransactions.length === 0 ? (
            <p className="text-body-md text-on-surface-variant py-gutter-md">
              No payment transactions recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-outline">
              {recentTransactions.map((tx) => {
                const simulated = tx.simulated === true || tx.provider === 'DEMO';
                return (
                  <div key={tx.id} className="py-3 flex items-center justify-between gap-gutter-sm">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-gutter-xs">
                        <p className="text-title-md text-on-surface truncate">
                          {tx.memberName || 'Member unavailable'}
                        </p>
                        <StatusBadge variant={simulated ? 'warning' : 'neutral'}>
                          {simulated ? 'Demo (Simulated)' : 'Razorpay'}
                        </StatusBadge>
                      </div>
                      <p className="font-mono text-label-sm text-on-surface-variant tabular-nums truncate">
                        {tx.planName || 'Plan unavailable'} · {tx.status} ·{' '}
                        {tx.reference || 'No reference'}
                      </p>
                    </div>
                    <span className="font-mono text-mono-md text-primary tabular-nums shrink-0">
                      {formatPaymentAmount(tx.amount, tx.currency)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </article>
      </section>
    </div>
  );
}

export default OverviewSection;
