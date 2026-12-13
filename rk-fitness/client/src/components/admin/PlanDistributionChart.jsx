function PlanDistributionChart({ planDistribution = [], activeMembers = 0 }) {
  const rows = Array.isArray(planDistribution) ? planDistribution : [];
  const totalActive = rows.reduce((sum, row) => sum + (Number(row.activeMembers) || 0), 0);
  const denominator = totalActive > 0 ? totalActive : Number(activeMembers) || 0;

  return (
    <article
      className="lg:col-span-5 bg-surface-container border border-outline rounded-lg p-gutter-lg flex flex-col justify-between gap-gutter-lg"
      aria-label="Active membership plan distribution"
    >
      <div>
        <h2 className="font-headline text-headline-md text-on-surface uppercase">
          Plan Distribution
        </h2>
        <p className="text-body-md text-on-surface-variant">
          Current active memberships ({denominator} active {denominator === 1 ? 'member' : 'members'})
        </p>
      </div>

      {rows.length === 0 ? (
        <div className="py-gutter-lg border-t border-outline" role="status">
          <p className="text-body-md text-on-surface-variant">
            No active memberships to distribute across plans yet.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-gutter-md border-t border-outline pt-gutter-md">
          {rows.map((row, index) => {
            const count = Number(row.activeMembers) || 0;
            const pct = denominator > 0 ? Math.round((count / denominator) * 100) : 0;
            const barClass =
              index === 0 ? 'bg-primary' : index === 1 ? 'bg-on-surface' : 'bg-on-surface-variant';

            return (
              <div key={row.planId || `${row.name}-${index}`} className="flex flex-col gap-gutter-xs">
                <div className="flex justify-between gap-gutter-sm text-body-md">
                  <span className="text-on-surface truncate">{row.name || 'Plan unavailable'}</span>
                  <span className="font-mono text-mono-md text-on-surface tabular-nums shrink-0">
                    {pct}% · {count}
                  </span>
                </div>
                <div
                  className="w-full h-3 bg-surface-container-low rounded-full overflow-hidden"
                  role="progressbar"
                  aria-label={`${row.name || 'Plan unavailable'}: ${count} active members (${pct}%)`}
                  aria-valuenow={pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div className={`h-full rounded-full ${barClass}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}

export default PlanDistributionChart;
