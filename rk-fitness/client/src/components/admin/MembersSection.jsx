import { useCallback, useEffect, useRef, useState } from 'react';
import { getAdminUsers } from '../../services/adminService.js';
import { formatDate } from '../../utils/formatters.js';
import StatusBadge from '../common/StatusBadge.jsx';
import {
  EmptyState,
  ErrorState,
  FilterControls,
  LoadingState,
  Pagination,
  SearchInput,
} from './AdminStateViews.jsx';

const USER_STATUS_OPTIONS = [
  { value: 'all', label: 'All Statuses' },
  { value: 'active', label: 'Active' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'pending', label: 'Pending' },
  { value: 'expired', label: 'Expired' },
  { value: 'none', label: 'No Membership' },
];

const STATUS_BADGE_MAP = {
  active: { label: 'Active', variant: 'success' },
  scheduled: { label: 'Scheduled', variant: 'primary' },
  pending: { label: 'Pending', variant: 'warning' },
  expired: { label: 'Expired', variant: 'error' },
  none: { label: 'No Membership', variant: 'neutral' },
};

function MembersSection() {
  const [users, setUsers] = useState([]);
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

  const loadUsers = useCallback(async () => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    setError('');
    try {
      const data = await getAdminUsers({
        page,
        limit: 20,
        search: debouncedSearch || undefined,
        status,
      });
      if (reqId !== requestIdRef.current) return;
      setUsers(data.users || []);
      setPagination(data.pagination || { page: 1, limit: 20, total: 0, totalPages: 0 });
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      setError(err.message);
    } finally {
      if (reqId === requestIdRef.current) setLoading(false);
    }
  }, [page, debouncedSearch, status]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  return (
    <section aria-label="Members Management" className="flex flex-col gap-gutter-md">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
        <SearchInput
          id="admin-members-search"
          label="Search members by name, email or phone"
          value={searchInput}
          onChange={setSearchInput}
          placeholder="Search name, email or phone..."
        />
        <FilterControls
          id="admin-members-status"
          label="Filter members by membership status"
          value={status}
          onChange={(nextStatus) => {
            setStatus(nextStatus);
            setPage(1);
          }}
          options={USER_STATUS_OPTIONS}
        />
      </div>

      {loading ? (
        <LoadingState label="Loading members..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadUsers} />
      ) : users.length === 0 ? (
        <EmptyState
          title="No members found"
          description="No registered members match your current search or filter."
        />
      ) : (
        <>
          <div className="w-full overflow-x-auto bg-surface-container border border-outline rounded-lg">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-outline bg-surface-container-low">
                  <th scope="col" className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant">
                    Name
                  </th>
                  <th scope="col" className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant">
                    Email
                  </th>
                  <th scope="col" className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant">
                    Phone
                  </th>
                  <th scope="col" className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant">
                    Joined
                  </th>
                  <th scope="col" className="px-gutter-lg py-gutter-md text-label-sm uppercase tracking-wider text-on-surface-variant">
                    Membership Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline">
                {users.map((member) => {
                  const badge = STATUS_BADGE_MAP[member.membershipStatus] || STATUS_BADGE_MAP.none;
                  return (
                    <tr
                      key={member.id}
                      className="hover:bg-surface-container-high transition-colors duration-state-change"
                    >
                      <td className="px-gutter-lg py-gutter-md text-body-md text-on-surface">
                        {member.name}
                      </td>
                      <td className="px-gutter-lg py-gutter-md text-body-md text-on-surface-variant">
                        {member.email}
                      </td>
                      <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-on-surface-variant tabular-nums">
                        {member.phone || '—'}
                      </td>
                      <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-on-surface-variant tabular-nums">
                        {formatDate(member.createdAt)}
                      </td>
                      <td className="px-gutter-lg py-gutter-md">
                        <div className="flex flex-wrap items-center gap-gutter-xs">
                          <StatusBadge variant={badge.variant}>{badge.label}</StatusBadge>
                          {member.hasScheduledRenewal ? (
                            <span className="text-label-sm text-primary uppercase tracking-wider">
                              + Scheduled renewal
                            </span>
                          ) : null}
                        </div>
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
            itemLabel="members"
          />
        </>
      )}
    </section>
  );
}

export default MembersSection;
