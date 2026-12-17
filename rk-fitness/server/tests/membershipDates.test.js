// Pure date arithmetic tests: no database required, so these always run.
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  addCalendarMonths,
  computeMembershipStart,
  computeMembershipWindow,
  remainingDays,
  remainingDaysAcross,
  isExpired,
} = require('../utils/membershipDates');

const utc = (y, m, d, h = 0, min = 0) => new Date(Date.UTC(y, m - 1, d, h, min));

test('adds 1, 6 and 12 calendar months', () => {
  assert.deepEqual(addCalendarMonths(utc(2026, 1, 15), 1), utc(2026, 2, 15));
  assert.deepEqual(addCalendarMonths(utc(2026, 1, 15), 6), utc(2026, 7, 15));
  assert.deepEqual(addCalendarMonths(utc(2026, 1, 15), 12), utc(2027, 1, 15));
});

test('clamps Jan 31 + 1 month to end of February (non-leap)', () => {
  assert.deepEqual(addCalendarMonths(utc(2026, 1, 31), 1), utc(2026, 2, 28));
});

test('clamps Jan 31 + 1 month to Feb 29 in a leap year', () => {
  assert.deepEqual(addCalendarMonths(utc(2028, 1, 31), 1), utc(2028, 2, 29));
});

test('clamps Aug 31 + 6 months to Feb 28', () => {
  assert.deepEqual(addCalendarMonths(utc(2026, 8, 31), 6), utc(2027, 2, 28));
});

test('clamps Mar 31 + 1 month to Apr 30', () => {
  assert.deepEqual(addCalendarMonths(utc(2026, 3, 31), 1), utc(2026, 4, 30));
});

test('preserves time-of-day across the month shift', () => {
  assert.deepEqual(addCalendarMonths(utc(2026, 1, 31, 18, 45), 1), utc(2026, 2, 28, 18, 45));
});

test('rolls across a year boundary', () => {
  assert.deepEqual(addCalendarMonths(utc(2026, 12, 31), 2), utc(2027, 2, 28));
});

test('rejects negative or non-integer months', () => {
  assert.throws(() => addCalendarMonths(utc(2026, 1, 1), -1), /non-negative integer/);
  assert.throws(() => addCalendarMonths(utc(2026, 1, 1), 1.5), /non-negative integer/);
});

test('rejects an invalid date', () => {
  assert.throws(() => addCalendarMonths(new Date('nope'), 1), /Invalid date/);
});

test('new membership starts now when nothing is active', () => {
  const now = utc(2026, 5, 10);
  assert.deepEqual(computeMembershipStart(null, now), now);
  assert.deepEqual(computeMembershipStart(utc(2026, 5, 9), now), now);
});

test('renewal queues after an active endDate', () => {
  const now = utc(2026, 5, 10);
  const activeEnd = utc(2026, 6, 10);
  assert.deepEqual(computeMembershipStart(activeEnd, now), activeEnd);
});

test('queued renewal window runs from the old endDate', () => {
  const now = utc(2026, 5, 10);
  const { startDate, endDate } = computeMembershipWindow({
    activeEndDate: utc(2026, 6, 10),
    durationInMonths: 1,
    now,
  });
  assert.deepEqual(startDate, utc(2026, 6, 10));
  assert.deepEqual(endDate, utc(2026, 7, 10));
});

test('expired membership window starts from now', () => {
  const now = utc(2026, 5, 10);
  const { startDate, endDate } = computeMembershipWindow({
    activeEndDate: utc(2026, 1, 1),
    durationInMonths: 6,
    now,
  });
  assert.deepEqual(startDate, now);
  assert.deepEqual(endDate, utc(2026, 11, 10));
});

test('endDate is always later than startDate', () => {
  for (const months of [1, 6, 12]) {
    const now = utc(2026, 1, 31);
    const { startDate, endDate } = computeMembershipWindow({ durationInMonths: months, now });
    assert.ok(endDate > startDate, `${months} month window must end after it starts`);
  }
});

test('remainingDays rounds up partial days and floors at zero', () => {
  const now = utc(2026, 5, 10);
  assert.equal(remainingDays(utc(2026, 5, 20), now), 10);
  assert.equal(remainingDays(new Date(now.getTime() + 1000), now), 1);
  assert.equal(remainingDays(utc(2026, 5, 9), now), 0);
  assert.equal(remainingDays(null, now), 0);
});

test('remainingDaysAcross counts overlapping intervals once', () => {
  const now = utc(2026, 5, 10);
  const total = remainingDaysAcross(
    [
      { startDate: utc(2026, 5, 1), endDate: utc(2026, 5, 20) },
      { startDate: utc(2026, 5, 15), endDate: utc(2026, 6, 1) },
    ],
    now
  );
  assert.equal(total, 22, 'union runs from now to 1 June, not 10 + 17 days');
});

test('remainingDaysAcross preserves adjacent terms without double-counting the boundary', () => {
  const now = utc(2026, 5, 10);
  const total = remainingDaysAcross(
    [
      { startDate: utc(2026, 5, 1), endDate: utc(2026, 5, 20) },
      { startDate: utc(2026, 5, 20), endDate: utc(2026, 6, 9) },
    ],
    now
  );
  assert.equal(total, 30);
});

test('remainingDaysAcross excludes gaps and clips past intervals to now', () => {
  const now = utc(2026, 5, 10);
  assert.equal(
    remainingDaysAcross(
      [
        { startDate: utc(2026, 5, 1), endDate: utc(2026, 5, 15) },
        { startDate: utc(2026, 5, 20), endDate: utc(2026, 5, 25) },
      ],
      now
    ),
    10,
    '5 covered days after now plus 5 later days; the gap is not paid time'
  );
  assert.equal(
    remainingDaysAcross([{ startDate: utc(2026, 5, 1), endDate: utc(2026, 5, 15) }], now),
    5
  );
});

test('remainingDaysAcross ignores missing, invalid and fully past intervals', () => {
  const now = utc(2026, 5, 10);
  assert.equal(remainingDaysAcross([], now), 0);
  assert.equal(remainingDaysAcross(null, now), 0);
  assert.equal(
    remainingDaysAcross(
      [
        { startDate: null, endDate: utc(2026, 5, 20) },
        { startDate: utc(2026, 5, 1), endDate: null },
        { startDate: 'not-a-date', endDate: utc(2026, 5, 20) },
        { startDate: utc(2026, 5, 1), endDate: utc(2026, 5, 9) },
      ],
      now
    ),
    0
  );
});

test('isExpired is true at and after endDate', () => {
  const now = utc(2026, 5, 10);
  assert.equal(isExpired(utc(2026, 5, 10), now), true);
  assert.equal(isExpired(utc(2026, 5, 11), now), false);
  assert.equal(isExpired(null, now), false);
});
