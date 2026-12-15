import { useEffect, useState } from 'react';
import StatusBadge from '../common/StatusBadge.jsx';
import Button from '../common/Button.jsx';
import { getMembershipHistory } from '../../services/membershipService.js';
import { formatDate, formatDurationMonths } from '../../utils/formatters.js';

const STATUS_VARIANT = {
  Active: 'success',
  current: 'success',
  Pending: 'warning',
  pending: 'warning',
  Expired: 'neutral',
  expired: 'neutral',
  scheduled: 'primary',
  closed: 'neutral',
};

// Status alone cannot tell a current term from a paid future renewal. The API's date-derived
// state does that; fall back to the stored status for older responses.
const statusLabel = (membership) => {
  if (membership.state === 'scheduled') return 'Scheduled';
  if (membership.state === 'closed') return 'Closed';
  return membership.status;
};

const planLabel = (plan) => {
  if (!plan) return 'Plan unavailable';
  const duration = plan.durationInMonths
    ? ` (${formatDurationMonths(plan.durationInMonths)})`
    : '';
  return `${plan.name}${duration}`;
};

function MembershipHistorySection() {
  const [memberships, setMemberships] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const data = await getMembershipHistory();
        if (!cancelled) setMemberships(data);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  if (loading) {
    return (
      <div
        className="bg-surface-container border border-outline rounded-lg p-gutter-xl h-40 animate-pulse"
        aria-busy="true"
      >
        <span className="sr-only">Loading membership history...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="bg-surface-container border border-primary rounded-lg p-gutter-lg"
        role="alert"
      >
        <p className="text-body-md text-on-surface">{error}</p>
        <div className="pt-gutter-md">
          <Button variant="card" size="sm" onClick={() => setReloadKey((key) => key + 1)}>
            Retry
          </Button>
        </div>
      </div>
    );
  }

  if (memberships.length === 0) {
    return (
      <div className="bg-surface-container border border-outline rounded-lg p-gutter-lg">
        <p className="text-body-md text-on-surface-variant">
          No membership history yet. Your purchased and pending memberships will appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-surface-container border border-outline rounded-lg overflow-x-auto">
      <table className="w-full min-w-[760px] border-collapse text-left">
        <caption className="sr-only">Your membership history, newest first</caption>
        <thead className="bg-surface-container-low border-b border-outline">
          <tr>
            <th
              scope="col"
              className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant"
            >
              Plan
            </th>
            <th
              scope="col"
              className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant"
            >
              Status
            </th>
            <th
              scope="col"
              className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant"
            >
              Start Date
            </th>
            <th
              scope="col"
              className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant"
            >
              Expiry Date
            </th>
            <th
              scope="col"
              className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant"
            >
              Days Remaining
            </th>
            <th
              scope="col"
              className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant"
            >
              Purchased
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-outline">
          {memberships.map((membership) => (
            <tr
              key={membership.id}
              className="hover:bg-surface-container-high transition-colors duration-state-change"
            >
              <td className="px-gutter-lg py-gutter-md text-body-md text-on-surface">
                {planLabel(membership.plan)}
              </td>
              <td className="px-gutter-lg py-gutter-md">
                <StatusBadge
                  variant={STATUS_VARIANT[membership.state] || STATUS_VARIANT[membership.status] || 'neutral'}
                >
                  {statusLabel(membership)}
                </StatusBadge>
              </td>
              <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-on-surface-variant tabular-nums">
                {formatDate(membership.startDate)}
              </td>
              <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-on-surface-variant tabular-nums">
                {formatDate(membership.endDate)}
              </td>
              <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-on-surface tabular-nums">
                {membership.remainingDays ?? 0}
              </td>
              <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-on-surface-variant tabular-nums">
                {formatDate(membership.createdAt)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default MembershipHistorySection;
