import { describe, expect, it } from 'vitest';
import {
  budgetProgress,
  limitFor,
  periodContaining,
  recentPeriods,
  shiftPeriod,
  type BudgetSchedule,
} from './budget.js';

const monthly: BudgetSchedule = { period: 'month', startDate: '2026-09-01', endDate: null };
// 2026-11-02 is a Monday.
const weekly: BudgetSchedule = { period: 'week', startDate: '2026-11-02', endDate: null };
const yearly: BudgetSchedule = { period: 'year', startDate: '2026-01-01', endDate: null };
const trip: BudgetSchedule = { period: 'custom', startDate: '2026-12-20', endDate: '2027-01-03' };

describe('budget periods', () => {
  it('follows calendar months, including short ones', () => {
    expect(periodContaining(monthly, '2026-11-16')).toEqual({
      start: '2026-11-01',
      end: '2026-11-30',
    });
    expect(periodContaining(monthly, '2028-02-10')).toEqual({
      start: '2028-02-01',
      end: '2028-02-29',
    });
    const jan = periodContaining(monthly, '2027-01-31');
    expect(shiftPeriod(monthly, jan, 1)).toEqual({ start: '2027-02-01', end: '2027-02-28' });
    expect(shiftPeriod(monthly, jan, -2)).toEqual({ start: '2026-11-01', end: '2026-11-30' });
  });

  it('keeps the weekday a weekly budget started on', () => {
    expect(periodContaining(weekly, '2026-11-16')).toEqual({
      start: '2026-11-16',
      end: '2026-11-22',
    });
    expect(periodContaining(weekly, '2026-11-15')).toEqual({
      start: '2026-11-09',
      end: '2026-11-15',
    });
    // A Sunday-start budget stays Sunday-based.
    const sunday: BudgetSchedule = { period: 'week', startDate: '2026-11-01', endDate: null };
    expect(periodContaining(sunday, '2026-11-16')).toEqual({
      start: '2026-11-15',
      end: '2026-11-21',
    });
  });

  it('handles years and custom ranges', () => {
    expect(periodContaining(yearly, '2026-06-30')).toEqual({
      start: '2026-01-01',
      end: '2026-12-31',
    });
    expect(shiftPeriod(yearly, periodContaining(yearly, '2026-06-30'), -1)).toEqual({
      start: '2025-01-01',
      end: '2025-12-31',
    });
    expect(periodContaining(trip, '2026-11-16')).toEqual({
      start: '2026-12-20',
      end: '2027-01-03',
    });
    expect(shiftPeriod(trip, periodContaining(trip, '2026-12-25'), -1)).toEqual({
      start: '2026-12-20',
      end: '2027-01-03',
    });
  });

  it('lists recent periods back to the first, newest first', () => {
    expect(recentPeriods(monthly, '2026-11-16', 12).map((p) => p.start)).toEqual([
      '2026-11-01',
      '2026-10-01',
      '2026-09-01',
    ]);
    expect(recentPeriods(monthly, '2026-11-16', 2)).toHaveLength(2);
    expect(recentPeriods(weekly, '2026-11-16', 10).map((p) => p.start)).toEqual([
      '2026-11-16',
      '2026-11-09',
      '2026-11-02',
    ]);
    // Before the first period: just the first.
    expect(recentPeriods(monthly, '2026-01-10', 5).map((p) => p.start)).toEqual(['2026-09-01']);
    expect(recentPeriods(trip, '2026-11-16', 5)).toEqual([
      { start: '2026-12-20', end: '2027-01-03' },
    ]);
  });
});

describe('limitFor', () => {
  const limits = [
    { effectiveFrom: '2026-11-01', amount: '2500000' },
    { effectiveFrom: '2026-09-01', amount: '2000000' },
  ];
  it('uses the latest limit in effect on the first day of the period', () => {
    expect(limitFor(limits, '2026-09-01')).toBe('2000000');
    expect(limitFor(limits, '2026-10-01')).toBe('2000000');
    expect(limitFor(limits, '2026-11-01')).toBe('2500000');
    expect(limitFor(limits, '2027-03-01')).toBe('2500000');
  });
  it('falls back to the earliest limit before the first change', () => {
    expect(limitFor(limits, '2026-08-01')).toBe('2000000');
    expect(() => limitFor([], '2026-08-01')).toThrow();
  });
});

describe('budgetProgress', () => {
  const november = { start: '2026-11-01', end: '2026-11-30' };
  const base = { limit: '3000000', range: november, today: '2026-11-15', alertThreshold: 80 };

  it('is on track at an even pace, with allowance and projection', () => {
    const p = budgetProgress({ ...base, spent: '1500000' });
    expect(p).toMatchObject({
      state: 'current',
      status: 'on_track',
      remaining: '1500000.0000',
      daysTotal: 30,
      daysLeft: 16,
      used: 0.5,
      projected: '3000000.0000',
      dailyAllowance: '93750.0000',
    });
    expect(p.elapsed).toBe(0.5);
  });

  it('flags spending more than 10 points ahead of the pace', () => {
    expect(budgetProgress({ ...base, spent: '1800000' }).status).toBe('on_track'); // 60% vs 50%
    expect(budgetProgress({ ...base, spent: '1830000' }).status).toBe('spending_fast'); // 61%
  });

  it('warns at the threshold, at the limit, and over it', () => {
    expect(budgetProgress({ ...base, spent: '2400000' }).status).toBe('near_limit');
    expect(budgetProgress({ ...base, spent: '2399999.99' }).status).toBe('spending_fast');
    expect(budgetProgress({ ...base, spent: '3000000' })).toMatchObject({
      status: 'near_limit',
      remaining: '0.0000',
      dailyAllowance: null,
    });
    expect(budgetProgress({ ...base, spent: '3000000.01' })).toMatchObject({
      status: 'over',
      remaining: '-0.0100',
    });
    expect(budgetProgress({ ...base, spent: '2900000', alertThreshold: 100 }).status).toBe(
      'spending_fast',
    );
  });

  it('describes finished and upcoming periods without pace', () => {
    const past = budgetProgress({ ...base, spent: '2900000', today: '2026-12-02' });
    expect(past).toMatchObject({ state: 'past', status: 'near_limit', elapsed: 1, daysLeft: 0 });
    expect(past.projected).toBeNull();
    expect(budgetProgress({ ...base, spent: '2000000', today: '2026-12-02' }).status).toBe(
      'on_track',
    );
    const upcoming = budgetProgress({ ...base, spent: '0', today: '2026-10-20' });
    expect(upcoming).toMatchObject({
      state: 'upcoming',
      elapsed: 0,
      daysLeft: 30,
      status: 'on_track',
    });
  });

  it('counts the first and last day of the period', () => {
    expect(budgetProgress({ ...base, spent: '0', today: '2026-11-01' })).toMatchObject({
      daysLeft: 30,
      elapsed: 1 / 30,
    });
    expect(budgetProgress({ ...base, spent: '0', today: '2026-11-30' })).toMatchObject({
      daysLeft: 1,
      elapsed: 1,
      dailyAllowance: '3000000.0000',
    });
  });
});
