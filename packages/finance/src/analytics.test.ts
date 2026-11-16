import { describe, expect, it } from 'vitest';
import { amountChange, financialPerformance, monthKeys, savingsRate } from './analytics.js';

describe('analytics', () => {
  it('lists months back across year ends', () => {
    expect(monthKeys('2026-02', 4)).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
    expect(monthKeys('2026-11', 1)).toEqual(['2026-11']);
  });

  it('measures changes, with no percentage against zero', () => {
    expect(amountChange('1500000', '1000000')).toEqual({ amount: '500000.0000', percent: 0.5 });
    expect(amountChange('750000', '1000000')).toEqual({ amount: '-250000.0000', percent: -0.25 });
    expect(amountChange('100', '0')).toEqual({ amount: '100.0000', percent: null });
    // A negative net getting better is a positive change.
    expect(amountChange('-100', '-400').percent).toBe(0.75);
  });

  it('computes the savings rate only with income', () => {
    expect(savingsRate('10000000', '2500000')).toBe(0.25);
    expect(savingsRate('10000000', '-1000000')).toBe(-0.1);
    expect(savingsRate('0', '-50000')).toBeNull();
  });

  it('summarises complete months since tracking started', () => {
    const months = [
      { month: '2026-07', income: '0', expenses: '0', net: '0', partial: false },
      { month: '2026-08', income: '10000000', expenses: '7000000', net: '3000000', partial: false },
      {
        month: '2026-09',
        income: '10000000',
        expenses: '11000000',
        net: '-1000000',
        partial: false,
      },
      { month: '2026-10', income: '12000000', expenses: '8000000', net: '4000000', partial: false },
      { month: '2026-11', income: '1000000', expenses: '9000000', net: '-8000000', partial: true },
    ];
    expect(financialPerformance(months, '2026-08')).toEqual({
      monthsWithData: 3,
      totalIncome: '32000000.0000',
      totalExpenses: '26000000.0000',
      totalNet: '6000000.0000',
      averageIncome: '10666666.6667',
      averageExpenses: '8666666.6667',
      averageNet: '2000000.0000',
      savingsRate: 0.1875,
      bestMonth: { month: '2026-10', net: '4000000.0000' },
      worstMonth: { month: '2026-09', net: '-1000000.0000' },
      positiveMonths: 2,
    });
  });

  it('has nothing to say without complete months', () => {
    const p = financialPerformance(
      [{ month: '2026-11', income: '5', expenses: '1', net: '4', partial: true }],
      '2026-11',
    );
    expect(p).toMatchObject({
      monthsWithData: 0,
      averageNet: null,
      bestMonth: null,
      worstMonth: null,
    });
    expect(financialPerformance([], null).monthsWithData).toBe(0);
  });
});
