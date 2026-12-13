import { formatDate } from '../../utils/formatters.js';

function MemberProfileSection({ profile }) {
  if (!profile) {
    return (
      <div className="bg-surface-container border border-outline rounded-lg p-gutter-lg">
        <p className="text-body-md text-on-surface-variant">
          Profile unavailable. Please refresh the page.
        </p>
      </div>
    );
  }

  const rows = [
    { label: 'Full Name', value: profile.name || '—', mono: false },
    { label: 'Email', value: profile.email || '—', mono: false, breakAll: true },
    { label: 'Phone', value: profile.phone || '—', mono: true },
    { label: 'Member Since', value: formatDate(profile.createdAt), mono: true },
  ];

  return (
    <div className="bg-surface-container border border-outline rounded-lg p-gutter-lg">
      <dl className="divide-y divide-outline">
        {rows.map((row) => (
          <div
            key={row.label}
            className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-xs sm:gap-gutter-md"
          >
            <dt className="text-body-md text-on-surface-variant">{row.label}</dt>
            <dd
              className={`text-body-md text-on-surface ${row.mono ? 'font-mono text-mono-md tabular-nums' : ''} ${
                row.breakAll ? 'break-all sm:text-right' : ''
              }`}
            >
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export default MemberProfileSection;
