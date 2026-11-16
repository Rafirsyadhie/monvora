import { describe, expect, it } from 'vitest';
import {
  firstOnOrAfter,
  occurrenceAt,
  occurrencesBetween,
  type RecurrenceRule,
} from './recurrence.js';

const rule = (r: Partial<RecurrenceRule>): RecurrenceRule => ({
  frequency: 'monthly',
  interval: 1,
  startDate: '2026-01-31',
  endDate: null,
  ...r,
});

describe('recurrence', () => {
  it('keeps month-end rules on the last day without drifting', () => {
    const monthEnd = rule({});
    expect([0, 1, 2, 3].map((n) => occurrenceAt(monthEnd, n))).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ]);
    expect(occurrenceAt(rule({ startDate: '2028-01-31' }), 1)).toBe('2028-02-29');
    const leapDay = rule({ frequency: 'yearly', startDate: '2028-02-29' });
    expect(occurrenceAt(leapDay, 1)).toBe('2029-02-28');
    expect(occurrenceAt(leapDay, 4)).toBe('2032-02-29');
  });

  it('supports intervals for every frequency', () => {
    expect(
      occurrencesBetween(
        rule({ frequency: 'weekly', interval: 2, startDate: '2026-11-02' }),
        '2026-11-01',
        '2026-12-31',
      ),
    ).toEqual(['2026-11-02', '2026-11-16', '2026-11-30', '2026-12-14', '2026-12-28']);
    expect(
      occurrencesBetween(
        rule({ frequency: 'daily', interval: 3, startDate: '2026-11-14' }),
        '2026-11-15',
        '2026-11-25',
      ),
    ).toEqual(['2026-11-17', '2026-11-20', '2026-11-23']);
    expect(
      occurrencesBetween(
        rule({ interval: 3, startDate: '2026-01-25' }),
        '2026-01-01',
        '2026-12-31',
      ),
    ).toEqual(['2026-01-25', '2026-04-25', '2026-07-25', '2026-10-25']);
  });

  it('stops at the end date and at the limit', () => {
    const r = rule({ startDate: '2026-01-25', endDate: '2026-04-30' });
    expect(occurrencesBetween(r, '2026-01-01', '2026-12-31')).toEqual([
      '2026-01-25',
      '2026-02-25',
      '2026-03-25',
      '2026-04-25',
    ]);
    expect(firstOnOrAfter(r, '2026-04-26')).toBeNull();
    const daily = rule({ frequency: 'daily', startDate: '2020-01-01' });
    expect(occurrencesBetween(daily, '2020-01-01', '2026-12-31', 5)).toHaveLength(5);
  });

  it('finds the next date on or after a day, also far from the start', () => {
    const payday = rule({ startDate: '2025-03-25' });
    expect(firstOnOrAfter(payday, '2026-11-16')).toBe('2026-11-25');
    expect(firstOnOrAfter(payday, '2026-11-25')).toBe('2026-11-25');
    expect(firstOnOrAfter(payday, '2024-01-01')).toBe('2025-03-25');
    const daily = rule({ frequency: 'daily', startDate: '2016-01-01' });
    expect(firstOnOrAfter(daily, '2026-11-16')).toBe('2026-11-16');
    expect(occurrencesBetween(daily, '2026-11-16', '2026-11-18')).toEqual([
      '2026-11-16',
      '2026-11-17',
      '2026-11-18',
    ]);
  });
});
