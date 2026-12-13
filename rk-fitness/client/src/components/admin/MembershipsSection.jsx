import { useCallback, useEffect, useRef, useState } from 'react';
import { getAdminMemberships } from '../../services/adminService.js';
import { formatDate, formatDurationMonths } from '../../utils/formatters.js';
import StatusBadge from '../common/StatusBadge.jsx';
import {
  EmptyState,
  ErrorState,
  FilterControls,
  LoadingState,
  Pagination,
  SearchInput,
} from './AdminStateViews.jsx';

const MEMBERSHIP_STATUS_OPTIONS = [
  { value: 'all', label: 'All Statuses' },
  { value: 'Active', label: 'Active' },
  { value: 'Scheduled', label: 'Scheduled Renewal' },
  { value: 'Pending', label: 'Pending' },
  { value: 'Expired', label: 'Expired' },
];

const MEMBERSHIP_BADGE = {
  Active: { label: 'Active', variant: 'success' },
  Scheduled: { label: 'Scheduled Renewal', variant: 'primary' },
  Pending: { label: 'Pending', variant: 'warning' },
  Expired: { label: 'Expired', variant: 'error' },
};

function MembershipsSection() {
  const [memberships, setMemberships] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestIdRef = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadMemberships = useCallback(async () => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    setError('');
    try {
      const data = await getAdminMemberships({
        page,
        limit: 20,
        search: debouncedSearch || undefined,
        status,
      });
      if (reqId !== requestIdRef.current) return;
      setMemberships(data.memberships || []);
      setPagination(data.pagination || { page: 1, limit: 20, total: 0, totalPages: 0 });
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      setError(err.message);
    } finally {
      if (reqId === requestIdRef.current) setLoading(false);
    }
  }, [page, debouncedSearch, status]);

  useEffect(() => {
    loadMemberships();
  }, [loadMemberships]);

  return (
    <section aria-label="Membership Records" className="flex flex-col gap-gutter-md">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
        <SearchInput
          id="admin-memberships-search"
          label="Search memberships by member name or email"
          value={searchInput}
          onChange={setSearchInput}
          placeholder="Search member name or email..."
        />
        <FilterControls
          id="admin-memberships-status"
          label="Filter memberships by status"
          value={status}
          onChange={(nextStatus) => {
            setStatus(nextStatus);
            setPage(1);
          }}
          options={MEMBERSHIP_STATUS_OPTIONS}
        />
      </div>

      {loading ? (
        <LoadingState label="Loading membership records..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadMemberships} />
      ) : memberships.length === 0 ? (
        <EmptyState
          title="No memberships found"
          description="No membership records match your current search or status filter."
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
                    Start Date
                  </th>
                  <th scope="col" className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant">
                    End Date
                  </th>
                  <th scope="col" className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline">
                {memberships.map((record) => {
                  const badge = MEMBERSHIP_BADGE[record.status] || {
                    label: record.status,
                    variant: 'neutral',
                  };
                  return (
                    <tr
                      key={record.id}
                      className="hover:bg-surface-container-high transition-colors duration-state-change"
                    >
                      <td className="px-gutter-lg py-gutter-md">
                        <p className="text-body-md text-on-surface">
                          {record.member?.name || 'Member unavailable'}
                        </p>
                        {record.member?.email ? (
                          <p className="text-label-sm text-on-surface-variant">
                            {record.member.email}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-gutter-lg py-gutter-md text-body-md text-on-surface-variant">
                        {record.plan
                          ? `${record.plan.name} (${formatDurationMonths(record.plan.durationInMonths)})`
                          : 'Plan unavailable'}
                      </td>
                      <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-on-surface-variant tabular-nums">
                        {formatDate(record.startDate)}
                      </td>
                      <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-on-surface-variant tabular-nums">
                        {formatDate(record.endDate)}
                      </td>
                      <td className="px-gutter-lg py-gutter-md">
                        <StatusBadge variant={badge.variant}>{badge.label}</StatusBadge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <Pagination
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            onPageChange={setPage}
            itemLabel="memberships"
          />
        </>
      )}
    </section>
  );
}

export default MembershipsSection;
