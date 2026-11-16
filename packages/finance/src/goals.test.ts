import { describe, expect, it } from 'vitest';
import { goalProgress, wholeMonthsBetween } from './goals.js';

describe('wholeMonthsBetween', () => {
  it('counts calendar months that fully fit', () => {
    expect(wholeMonthsBetween('2026-11-16', '2027-05-16')).toBe(6);
    expect(wholeMonthsBetween('2026-11-16', '2027-05-15')).toBe(5);
    expect(wholeMonthsBetween('2026-11-16', '2026-11-30')).toBe(0);
    expect(wholeMonthsBetween('2026-01-31', '2026-02-28')).toBe(1);
  });
});

describe('goalProgress', () => {
  const today = '2026-11-16';

  it('spreads what is left over the months until the target date', () => {
    expect(
      goalProgress({ target: '15000000', allocated: '6000000', targetDate: '2027-05-16', today }),
    ).toEqual({
      remaining: '9000000.0000',
      progress: 0.4,
      achieved: false,
      monthsLeft: 6,
      monthlyNeeded: '1500000.0000',
      overdue: false,
    });
  });

  it('asks for the whole remainder when less than a month is left', () => {
    expect(
      goalProgress({ target: '1000000', allocated: '400000', targetDate: '2026-11-30', today }),
    ).toMatchObject({ monthsLeft: 1, monthlyNeeded: '600000.0000' });
  });

  it('knows when a goal is reached, has no date, or is overdue', () => {
    expect(
      goalProgress({ target: '1000000', allocated: '1250000', targetDate: '2027-01-01', today }),
    ).toMatchObject({ achieved: true, remaining: '0.0000', progress: 1, monthlyNeeded: null });
    expect(
      goalProgress({ target: '1000000', allocated: '0', targetDate: null, today }),
    ).toMatchObject({
      achieved: false,
      progress: 0,
      monthsLeft: null,
      monthlyNeeded: null,
      overdue: false,
    });
    expect(
      goalProgress({ target: '1000000', allocated: '500000', targetDate: '2026-10-01', today }),
    ).toMatchObject({ overdue: true, monthlyNeeded: null, remaining: '500000.0000' });
  });
});
