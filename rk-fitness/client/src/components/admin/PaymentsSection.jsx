import { useCallback, useEffect, useRef, useState } from 'react';
import { getAdminPayments } from '../../services/adminService.js';
import { formatDate, formatPaymentAmount } from '../../utils/formatters.js';
import StatusBadge from '../common/StatusBadge.jsx';
import {
  EmptyState,
  ErrorState,
  FilterControls,
  LoadingState,
  Pagination,
  SearchInput,
} from './AdminStateViews.jsx';

const PAYMENT_STATUS_OPTIONS = [
  { value: 'all', label: 'All Statuses' },
  { value: 'Created', label: 'Created' },
  { value: 'Pending', label: 'Pending' },
  { value: 'Captured', label: 'Captured' },
  { value: 'Failed', label: 'Failed' },
  { value: 'Refunded', label: 'Refunded' },
];

const PAYMENT_BADGE = {
  Captured: 'success',
  Pending: 'warning',
  Created: 'neutral',
  Failed: 'error',
  Refunded: 'neutral',
};

const isSimulatedPayment = (payment) =>
  payment?.simulated === true || payment?.provider === 'DEMO';

function PaymentsSection() {
  const [payments, setPayments] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const requestIdRef = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const dateRangeInvalid = Boolean(fromDate && toDate && fromDate > toDate);

  const loadPayments = useCallback(async () => {
    // Invalidate any in-flight request before branching so a stale response cannot
    // overwrite the validation message or show outdated rows.
    const reqId = ++requestIdRef.current;
    if (dateRangeInvalid) {
      setLoading(false);
      setError('Start date cannot be later than end date.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const data = await getAdminPayments({
        page,
        limit: 20,
        search: debouncedSearch || undefined,
        status,
        from: fromDate || undefined,
        to: toDate || undefined,
      });
      if (reqId !== requestIdRef.current) return;
      setPayments(data.payments || []);
      setPagination(data.pagination || { page: 1, limit: 20, total: 0, totalPages: 0 });
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      setError(err.message);
    } finally {
      if (reqId === requestIdRef.current) setLoading(false);
    }
  }, [page, debouncedSearch, status, fromDate, toDate, dateRangeInvalid]);

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  return (
    <section aria-label="Payments Management" className="flex flex-col gap-gutter-md">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-md">
        <SearchInput
          id="admin-payments-search"
          label="Search payments by member or reference"
          value={searchInput}
          onChange={setSearchInput}
          placeholder="Search member or payment reference..."
        />

        <div className="flex flex-wrap items-end gap-gutter-sm">
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="admin-payments-from" className="text-label-sm text-on-surface-variant">
              From (UTC)
            </label>
            <input
              id="admin-payments-from"
              type="date"
              value={fromDate}
              onChange={(event) => {
                setFromDate(event.target.value);
                setPage(1);
              }}
              className="bg-surface-container border border-outline-variant focus:border-primary focus:ring-1 focus:ring-primary rounded px-gutter-md py-2 text-body-md text-on-surface"
            />
          </div>

          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="admin-payments-to" className="text-label-sm text-on-surface-variant">
              To (UTC)
            </label>
            <input
              id="admin-payments-to"
              type="date"
              value={toDate}
              onChange={(event) => {
                setToDate(event.target.value);
                setPage(1);
              }}
              className="bg-surface-container border border-outline-variant focus:border-primary focus:ring-1 focus:ring-primary rounded px-gutter-md py-2 text-body-md text-on-surface"
            />
          </div>

          <FilterControls
            id="admin-payments-status"
            label="Filter payments by status"
            value={status}
            onChange={(nextStatus) => {
              setStatus(nextStatus);
              setPage(1);
            }}
            options={PAYMENT_STATUS_OPTIONS}
          />
        </div>
      </div>

      {loading ? (
        <LoadingState label="Loading payment records..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadPayments} />
      ) : payments.length === 0 ? (
        <EmptyState
          title="No payments found"
          description="No payment records match your current search, date range, or status filter."
        />
      ) : (
        <>
          <div className="w-full overflow-x-auto bg-surface-container border border-outline rounded-lg">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-outline bg-surface-container-low">
                  <th scope="col" className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant">
                    Member
                  </th>
                  <th scope="col" className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant">
                    Plan
                  </th>
                  <th scope="col" className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant">
                    Amount
                  </th>
                  <th scope="col" className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant">
                    Reference
                  </th>
                  <th scope="col" className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant">
                    Provider
                  </th>
                  <th scope="col" className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant">
                    Date
                  </th>
                  <th scope="col" className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline">
                {payments.map((payment) => (
                  <tr
                    key={payment.id}
                    className="hover:bg-surface-container-high transition-colors duration-state-change"
                  >
                    <td className="px-gutter-lg py-gutter-md">
                      <p className="text-body-md text-on-surface">
                        {payment.member?.name || 'Member unavailable'}
                      </p>
                      {payment.member?.email ? (
                        <p className="text-label-sm text-on-surface-variant">
                          {payment.member.email}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-gutter-lg py-gutter-md text-body-md text-on-surface-variant">
                      {payment.plan?.name || 'Plan unavailable'}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-on-surface tabular-nums">
                      {formatPaymentAmount(payment.amount, payment.currency)}
                    </td>
                    <td
                      className="px-gutter-lg py-gutter-md font-mono text-mono-md text-on-surface-variant tabular-nums break-all"
                      title={
                        isSimulatedPayment(payment)
                          ? 'Synthetic Demo Mode reference — no real money was collected.'
                          : 'Razorpay Test Mode reference'
                      }
                    >
                      {payment.reference || '—'}
                    </td>
                    <td className="px-gutter-lg py-gutter-md">
                      <StatusBadge variant={isSimulatedPayment(payment) ? 'warning' : 'neutral'}>
                        {isSimulatedPayment(payment) ? 'Demo (Simulated)' : 'Razorpay'}
                      </StatusBadge>
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-on-surface-variant tabular-nums">
                      {formatDate(payment.createdAt)}
                    </td>
                    <td className="px-gutter-lg py-gutter-md">
                      <StatusBadge variant={PAYMENT_BADGE[payment.status] || 'neutral'}>
                        {payment.status}
                      </StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            onPageChange={setPage}
            itemLabel="payments"
          />
        </>
      )}
    </section>
  );
}

export default PaymentsSection;
