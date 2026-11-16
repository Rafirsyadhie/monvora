import { describe, expect, it } from 'vitest';
import { INSIGHT_RULES } from '@monvora/shared';
import { describeInsight } from '@/features/insights/describe';
import { exampleInsight, LEDGER, LEDGER_NET, MONTH, monthBefore } from './examples';

// The landing page's example figures must be internally consistent: a visitor
// who adds them up gets the totals shown. Integers of hundredths keep this exact.
const cents = (amount: string) => Math.round(Number(amount) * 100);

describe('landing examples', () => {
  it('cash flow and budgets add up', () => {
    expect(cents(MONTH.income) - cents(MONTH.expenses)).toBe(cents(MONTH.net));
    for (const b of MONTH.budgets) {
      expect(cents(b.limit) - cents(b.spent), b.name).toBe(cents(b.remaining));
    }
  });

  it("the ledger day's net is its non-transfer amounts in rupiah", () => {
    const net = LEDGER.filter((i) => i.type !== 'transfer').reduce((sum, i) => {
      const idr = i.currency === 'IDR' ? i.amount : i.baseAmount!;
      return sum + (i.type === 'income' ? cents(idr) : -cents(idr));
    }, 0);
    expect(net).toBe(cents(LEDGER_NET));
    const usd = LEDGER.find((i) => i.currency === 'USD')!;
    expect(cents(usd.baseAmount!)).toBe(Math.round(2.99 * 16280 * 100));
  });

  it('the insight follows its rule and compares last month with the three before', () => {
    const today = new Date(2026, 0, 15);
    const i = exampleInsight(today);
    if (i.rule !== 'spending_change') throw new Error('expected a spending change');
    expect(i.month).toBe('2025-12');
    expect(i.history.map((h) => h.month)).toEqual(['2025-09', '2025-10', '2025-11']);
    const average = i.history.reduce((s, h) => s + cents(h.amount), 0) / i.history.length;
    expect(average).toBe(cents(i.average));
    expect(cents(i.amount) - average).toBe(cents(i.change.amount));
    expect(i.change.percent).toBeCloseTo((cents(i.amount) - average) / average, 4);
    expect(i.change.percent!).toBeGreaterThanOrEqual(INSIGHT_RULES.spendingChange.minRatio);
    expect(i.basis.to).toBe('2025-12-31');
    expect(describeInsight(i, 'IDR', 'en-ID', 'en-GB').title).toBe(
      'You spent 18% more in December 2025',
    );
  });

  it('counts months back across a year boundary', () => {
    expect(monthBefore(new Date(2026, 2, 31), 1)).toBe('2026-02');
    expect(monthBefore(new Date(2026, 0, 1), 4)).toBe('2025-09');
  });
});
