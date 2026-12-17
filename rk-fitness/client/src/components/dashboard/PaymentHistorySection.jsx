import { useEffect, useState } from 'react';
import StatusBadge from '../common/StatusBadge.jsx';
import Button from '../common/Button.jsx';
import { getPaymentHistory } from '../../services/paymentService.js';
import {
  formatDate,
  formatDurationMonths,
  formatPaymentAmount,
} from '../../utils/formatters.js';

const STATUS_VARIANT = {
  Captured: 'success',
  Pending: 'warning',
  Created: 'neutral',
  Failed: 'error',
  Refunded: 'neutral',
};

const isSimulatedPayment = (payment) =>
  payment?.simulated === true || payment?.provider === 'DEMO';
const providerLabel = (payment) => (isSimulatedPayment(payment) ? 'Demo (Simulated)' : 'Razorpay');
const planLabel = (plan) => {
  if (!plan) return 'Plan unavailable';
  const duration = plan.durationInMonths
    ? ` (${formatDurationMonths(plan.durationInMonths)})`
    : '';
  return `${plan.name}${duration}`;
};

function PaymentHistorySection() {
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const data = await getPaymentHistory();
        if (!cancelled) setPayments(data);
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
        <span className="sr-only">Loading payment history...</span>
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

  if (payments.length === 0) {
    return (
      <div className="bg-surface-container border border-outline rounded-lg p-gutter-lg">
        <p className="text-body-md text-on-surface-variant">
          No payments yet. Completed and pending payments will appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-gutter-sm">
      <div className="bg-surface-container border border-outline rounded-lg overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-left">
          <caption className="sr-only">
            Your payment history, newest first. Amounts are shown in the payment currency.
            Demo Mode entries are simulated and never represent real payments.
          </caption>
          <thead className="bg-surface-container-low border-b border-outline">
            <tr>
              <th
                scope="col"
                className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant"
              >
                Payment Reference
              </th>
              <th
                scope="col"
                className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant"
              >
                Provider
              </th>
              <th
                scope="col"
                className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant"
              >
                Date
              </th>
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
                Amount
              </th>
              <th
                scope="col"
                className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant"
              >
                Status
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline">
            {payments.map((payment) => {
              const isInr = String(payment.currency || 'INR').toUpperCase() === 'INR';
              return (
                <tr
                  key={payment.id}
                  className="hover:bg-surface-container-high transition-colors duration-state-change"
                >
                  <td
                    className="px-gutter-lg py-gutter-md font-mono text-mono-md text-on-surface tabular-nums break-all"
                    title={
                      isSimulatedPayment(payment)
                        ? 'Synthetic Demo Mode reference — no real transaction occurred.'
                        : 'Razorpay payment reference'
                    }
                  >
                    {payment.reference || '—'}
                  </td>
                  <td className="px-gutter-lg py-gutter-md">
                    <StatusBadge variant={isSimulatedPayment(payment) ? 'warning' : 'neutral'}>
                      {providerLabel(payment)}
                    </StatusBadge>
                  </td>
                  <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-on-surface-variant tabular-nums">
                    {formatDate(payment.createdAt)}
                  </td>
                  <td className="px-gutter-lg py-gutter-md text-body-md text-on-surface">
                    {planLabel(payment.plan)}
                  </td>
                  <td
                    className="px-gutter-lg py-gutter-md font-mono text-mono-md text-on-surface tabular-nums"
                    title={
                      isInr
                        ? undefined
                        : 'Amount shown in its stored currency. No INR conversion is applied.'
                    }
                  >
                    {formatPaymentAmount(payment.amount, payment.currency)}
                  </td>
                  <td className="px-gutter-lg py-gutter-md">
                    <StatusBadge variant={STATUS_VARIANT[payment.status] || 'neutral'}>
                      {payment.status}
                    </StatusBadge>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {payments.length >= 50 ? (
        <p className="text-label-sm text-on-surface-variant">
          Showing your latest 50 payments.
        </p>
      ) : null}
      {payments.some(isSimulatedPayment) ? (
        <p className="text-label-sm text-on-surface-variant">
          “Demo (Simulated)” entries were produced by the Demo Mode payment provider. They use
          synthetic references and no real money was charged.
        </p>
      ) : null}
    </div>
  );
}

export default PaymentHistorySection;
