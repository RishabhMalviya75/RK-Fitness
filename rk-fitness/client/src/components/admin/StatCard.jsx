function StatCard({ label, value, icon, accent = 'default', helper }) {
  const valueClass =
    accent === 'primary'
      ? 'text-primary'
      : accent === 'success'
        ? 'text-success'
        : accent === 'warning'
          ? 'text-warning'
          : 'text-on-surface';

  const iconClass =
    accent === 'success'
      ? 'text-success'
      : accent === 'error'
        ? 'text-error'
        : accent === 'warning'
          ? 'text-warning'
          : 'text-primary';

  return (
    <article className="bg-surface-container border border-outline rounded-lg p-gutter-lg flex flex-col gap-gutter-sm">
      <div className="flex items-center justify-between gap-gutter-sm">
        <span className="text-label-sm uppercase tracking-wider text-on-surface-variant">
          {label}
        </span>
        {icon ? (
          <span className={`material-symbols-outlined ${iconClass}`} aria-hidden="true">
            {icon}
          </span>
        ) : null}
      </div>
      <p className={`font-mono text-display-lg-mobile tabular-nums ${valueClass}`}>{value}</p>
      {helper ? <p className="text-label-sm text-on-surface-variant">{helper}</p> : null}
    </article>
  );
}

export default StatCard;
