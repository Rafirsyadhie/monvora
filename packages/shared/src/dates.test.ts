import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  daysBetween,
  endOfMonth,
  isValidTimeZone,
  presetRange,
  startOfWeek,
  todayIn,
} from './dates.js';
import { isoDateSchema } from './date-schema.js';

describe('calendar arithmetic', () => {
  it('adds days across month and leap-year boundaries', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
  });

  it('clamps month addition to the last day of the month', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-03-15', -3)).toBe('2025-12-15');
  });

  it('knows month ends and day counts', () => {
    expect(endOfMonth('2026-02-10')).toBe('2026-02-28');
    expect(endOfMonth('2026-12-01')).toBe('2026-12-31');
    expect(daysBetween('2026-11-01', '2026-11-30')).toBe(29);
  });

  it('starts weeks on Monday or Sunday', () => {
    // 2026-11-15 is a Sunday.
    expect(startOfWeek('2026-11-15', 1)).toBe('2026-11-09');
    expect(startOfWeek('2026-11-15', 0)).toBe('2026-11-15');
    expect(startOfWeek('2026-11-16', 1)).toBe('2026-11-16');
  });
});

describe('todayIn', () => {
  it('uses the user’s time zone, not the server’s', () => {
    // 17:30 UTC on 15 Nov is already 16 Nov in Jakarta (UTC+7).
    const instant = new Date('2026-11-15T17:30:00Z');
    expect(todayIn('Asia/Jakarta', instant)).toBe('2026-11-16');
    expect(todayIn('America/New_York', instant)).toBe('2026-11-15');
  });

  it('validates IANA time zones', () => {
    expect(isValidTimeZone('Asia/Makassar')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
  });
});

describe('presetRange', () => {
  const today = '2026-11-15';
  it.each([
    ['week', 1, { from: '2026-11-09', to: '2026-11-15' }],
    ['month', 1, { from: '2026-11-01', to: '2026-11-30' }],
    ['last_month', 1, { from: '2026-10-01', to: '2026-10-31' }],
    ['year', 1, { from: '2026-01-01', to: '2026-12-31' }],
  ] as const)('%s', (preset, weekStartsOn, expected) => {
    expect(presetRange(preset, today, weekStartsOn)).toEqual(expected);
  });

  it('handles last month from January', () => {
    expect(presetRange('last_month', '2027-01-20', 1)).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });
  });
});

describe('isoDateSchema', () => {
  it('accepts real dates only', () => {
    expect(isoDateSchema.safeParse('2026-11-15').success).toBe(true);
    expect(isoDateSchema.safeParse('2026-02-30').success).toBe(false);
    expect(isoDateSchema.safeParse('15/11/2026').success).toBe(false);
  });
});
