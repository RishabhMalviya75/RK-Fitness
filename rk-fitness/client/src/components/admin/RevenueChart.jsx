import { formatPaymentAmount } from '../../utils/formatters.js';

function RevenueChart({ revenueTrend = [], currency = 'INR' }) {
  const entries = Array.isArray(revenueTrend) ? revenueTrend : [];
  const maxAmount = entries.reduce((max, item) => Math.max(max, Number(item.amount) || 0), 0);
  const periodLabel =
    entries.length > 0
      ? `${entries[0].label} – ${entries[entries.length - 1].label} (UTC)`
      : 'Last 6 UTC months';

  return (
    <article
      className="lg:col-span-7 bg-surface-container border border-outline rounded-lg p-gutter-lg flex flex-col gap-gutter-lg"
      aria-label="Six-month gross captured revenue chart"
    >
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <h2 className="font-headline text-headline-md text-on-surface uppercase">
            Gross Captured Revenue
          </h2>
          <p className="text-body-md text-on-surface-variant">{periodLabel}</p>
        </div>
        <span className="font-mono text-mono-md text-on-surface-variant">{currency}</span>
      </div>

      {entries.length === 0 || maxAmount === 0 ? (
        <div
          className="h-48 border-t border-outline pt-gutter-md flex items-center justify-center text-center"
          role="status"
        >
          <p className="text-body-md text-on-surface-variant">
            No captured revenue recorded in this 6-month UTC window yet.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-6 gap-gutter-sm sm:gap-gutter-md items-end h-48 pt-gutter-md border-t border-outline">
          {entries.map((entry, index) => {
            const amount = Number(entry.amount) || 0;
            const heightPct = maxAmount > 0 ? Math.max(amount > 0 ? 12 : 4, Math.round((amount / maxAmount) * 100)) : 4;
            const isLatest = index === entries.length - 1;
            const shortMonth = (entry.label || entry.month || '').split(' ')[0] || entry.month;
            const formatted = formatPaymentAmount(amount, entry.currency || currency);

            return (
              <div
                key={entry.month}
                className="flex flex-col items-center gap-gutter-xs h-full justify-end min-w-0"
              >
                <span className="font-mono text-label-sm text-on-surface-variant tabular-nums truncate max-w-full">
                  {formatted}
                </span>
                <div className="w-full flex-1 flex items-end">
                  <div
                    role="img"
                    aria-label={`${entry.label}: ${formatted}`}
                    style={{ height: `${heightPct}%` }}
                    className={`w-full rounded-t transition-all duration-surface-enter ${
                      isLatest
                        ? 'bg-primary'
                        : 'bg-surface-container-high border border-outline-variant'
                    }`}
                  />
                </div>
                <span
                  className={`text-label-sm truncate max-w-full ${
                    isLatest ? 'text-primary' : 'text-on-surface-variant'
                  }`}
                >
                  {shortMonth}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}

export default RevenueChart;
