import { describe, expect, test } from 'vitest';
import {
  formatCurrencyINR,
  formatDate,
  formatDurationMonths,
  formatPaymentAmount,
} from './formatters.js';

describe('formatDate', () => {
  test('formats a valid ISO date in UTC', () => {
    expect(formatDate('2026-01-15T00:00:00.000Z')).toBe('15 Jan 2026');
  });

  test('returns an em dash for missing, empty and invalid values', () => {
    expect(formatDate(null)).toBe('—');
    expect(formatDate(undefined)).toBe('—');
    expect(formatDate('')).toBe('—');
    expect(formatDate('not-a-date')).toBe('—');
    expect(formatDate(new Date('invalid'))).toBe('—');
  });
});

describe('formatPaymentAmount', () => {
  test('converts INR paise to rupees only for display', () => {
    expect(formatPaymentAmount(899900, 'INR')).toBe('₹8,999');
    expect(formatPaymentAmount(99900, 'INR')).toBe('₹999');
    expect(formatPaymentAmount(0, 'INR')).toBe('₹0');
  });

  test('keeps paise fractions in the INR display', () => {
    expect(formatPaymentAmount(99950, 'INR')).toBe('₹999.50');
  });

  test('never labels a non-INR amount as INR', () => {
    const usd = formatPaymentAmount(12345, 'USD');
    expect(usd).toBe('USD 12,345');
    expect(usd.includes('₹')).toBe(false);
    expect(formatPaymentAmount(12345, 'usd')).toBe('USD 12,345');
  });

  test('returns an em dash for an invalid amount', () => {
    expect(formatPaymentAmount(undefined, 'INR')).toBe('—');
    expect(formatPaymentAmount('not-a-number', 'INR')).toBe('—');
  });
});

describe('existing formatters', () => {
  test('formatCurrencyINR still formats rupee values', () => {
    expect(formatCurrencyINR(8999)).toBe('₹8,999');
  });

  test('formatDurationMonths still handles singular and plural', () => {
    expect(formatDurationMonths(1)).toBe('1 Month');
    expect(formatDurationMonths(12)).toBe('12 Months');
  });
});
