import { useAuth } from '../../context/AuthContext.jsx';
import { formatDate } from '../../utils/formatters.js';
import StatusBadge from '../common/StatusBadge.jsx';

function AdminProfileSection() {
  const { user } = useAuth();

  if (!user) return null;

  return (
    <section
      aria-label="Administrator Profile"
      className="bg-surface-container border border-outline rounded-lg p-gutter-xl max-w-2xl flex flex-col gap-gutter-lg"
    >
      <div className="flex items-center justify-between gap-gutter-md border-b border-outline pb-gutter-md">
        <div>
          <h2 className="font-headline text-headline-md text-on-surface uppercase">
            Administrator Account
          </h2>
          <p className="text-body-md text-on-surface-variant">
            Authenticated session details from your account record.
          </p>
        </div>
        <StatusBadge variant="primary">{user.role}</StatusBadge>
      </div>

      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-lg">
        <div>
          <dt className="text-label-sm uppercase tracking-widest text-on-surface-variant">Name</dt>
          <dd className="text-title-md text-on-surface pt-gutter-xs">{user.name}</dd>
        </div>

        <div>
          <dt className="text-label-sm uppercase tracking-widest text-on-surface-variant">Email</dt>
          <dd className="text-title-md text-on-surface pt-gutter-xs">{user.email}</dd>
        </div>

        {user.phone ? (
          <div>
            <dt className="text-label-sm uppercase tracking-widest text-on-surface-variant">
              Phone
            </dt>
            <dd className="font-mono text-mono-md text-on-surface pt-gutter-xs">{user.phone}</dd>
          </div>
        ) : null}

        {user.createdAt ? (
          <div>
            <dt className="text-label-sm uppercase tracking-widest text-on-surface-variant">
              Account Created
            </dt>
            <dd className="font-mono text-mono-md text-on-surface pt-gutter-xs">
              {formatDate(user.createdAt)}
            </dd>
          </div>
        ) : null}
      </dl>
    </section>
  );
}

export default AdminProfileSection;
