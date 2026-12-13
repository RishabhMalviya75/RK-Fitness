/**
 * Format an INR amount using Indian comma grouping (e.g., ₹4,999).
 */
export function formatCurrencyINR(amount) {
  const numeric = Number(amount);
  if (Number.isNaN(numeric)) return '₹0';
  return `₹${numeric.toLocaleString('en-IN')}`;
}

/**
 * Format duration in months cleanly (e.g., "1 Month", "6 Months").
 */
export function formatDurationMonths(months) {
  const count = Number(months) || 1;
  return `${count} ${count === 1 ? 'Month' : 'Months'}`;
}

/**
 * Format a date for the dashboard. Missing and invalid values are safe to render.
 * UTC is used so a date-only value never shifts a day across time zones.
 */
export function formatDate(value) {
  if (value === null || value === undefined || value === '') return '—';

  try {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeZone: 'UTC',
    }).format(date);
  } catch {
    return '—';
  }
}

/**
 * Format a payment amount for display.
 *
 * INR payments are stored in paise, so INR is converted to rupees only here in the
 * presentation layer. Other currencies are not converted: the stored amount is shown
 * with its own currency code and never with a rupee symbol.
 */
export function formatPaymentAmount(amount, currency = 'INR') {
  const numeric = Number(amount);
  if (!Number.isFinite(numeric)) return '—';

  const code =
    typeof currency === 'string' && currency.trim() ? currency.trim().toUpperCase() : 'INR';

  if (code !== 'INR') {
    return `${code} ${numeric.toLocaleString('en-IN')}`;
  }

  const fractionDigits = numeric % 100 === 0 ? 0 : 2;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(numeric / 100);
}
