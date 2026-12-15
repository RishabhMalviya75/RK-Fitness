// Calendar-month date arithmetic for memberships. All computation is UTC-only so results
// never depend on the server's local timezone. Phase 6 calls these at payment verification.

const clampDay = (year, monthIndex, day) => {
  // Day 0 of the next month is the last day of this month (monthIndex is 0-based).
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return Math.min(day, lastDay);
};

const addCalendarMonths = (date, months) => {
  const source = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(source.getTime())) throw new Error('Invalid date supplied');
  if (!Number.isInteger(months) || months < 0) {
    throw new Error('months must be a non-negative integer');
  }

  const year = source.getUTCFullYear();
  const monthIndex = source.getUTCMonth() + months;
  const day = clampDay(year, monthIndex, source.getUTCDate());

  return new Date(
    Date.UTC(
      source.getUTCFullYear(),
      monthIndex,
      day,
      source.getUTCHours(),
      source.getUTCMinutes(),
      source.getUTCSeconds(),
      source.getUTCMilliseconds()
    )
  );
};

// Start date for a membership bought at `now`:
// - an Active membership exists  -> queue directly after its endDate
// - nothing active              -> start now (after payment verification)
const computeMembershipStart = (activeEndDate, now = new Date()) => {
  if (activeEndDate instanceof Date && activeEndDate.getTime() > now.getTime()) {
    return new Date(activeEndDate.getTime());
  }
  return new Date(now.getTime());
};

const computeMembershipWindow = ({ activeEndDate = null, durationInMonths, now = new Date() }) => {
  const startDate = computeMembershipStart(activeEndDate, now);
  const endDate = addCalendarMonths(startDate, durationInMonths);

  if (!(endDate > startDate)) throw new Error('endDate must be later than startDate');
  return { startDate, endDate };
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Whole days left, rounded up so an endDate 30 seconds away still counts as 1 day.
const remainingDays = (endDate, now = new Date()) => {
  if (!endDate) return 0;
  const diff = new Date(endDate).getTime() - now.getTime();
  return diff <= 0 ? 0 : Math.ceil(diff / MS_PER_DAY);
};

// Distinct days covered from `now` onward by a set of [startDate, endDate) intervals.
// Overlapping (and adjacent) intervals are merged, so shared time is counted once; gaps are
// not covered and contribute nothing. Each merged stretch is rounded up once with the same
// rule as remainingDays.
const remainingDaysAcross = (intervals = [], now = new Date()) => {
  const nowMs = new Date(now).getTime();
  const segments = [];

  for (const interval of intervals || []) {
    if (!interval || !interval.startDate || !interval.endDate) continue;
    const startMs = new Date(interval.startDate).getTime();
    const endMs = new Date(interval.endDate).getTime();
    const start = Math.max(startMs, nowMs);
    if (Number.isFinite(start) && Number.isFinite(endMs) && endMs > start) {
      segments.push({ start, end: endMs });
    }
  }

  segments.sort((a, b) => a.start - b.start || a.end - b.end);

  let total = 0;
  let merged = null;
  for (const segment of segments) {
    if (!merged) {
      merged = { ...segment };
    } else if (segment.start <= merged.end) {
      merged.end = Math.max(merged.end, segment.end);
    } else {
      total += Math.ceil((merged.end - merged.start) / MS_PER_DAY);
      merged = { ...segment };
    }
  }
  if (merged) total += Math.ceil((merged.end - merged.start) / MS_PER_DAY);

  return total;
};

const isExpired = (endDate, now = new Date()) => Boolean(endDate) && new Date(endDate).getTime() <= now.getTime();

module.exports = {
  addCalendarMonths,
  computeMembershipStart,
  computeMembershipWindow,
  remainingDays,
  remainingDaysAcross,
  isExpired,
};
