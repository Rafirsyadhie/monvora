import type { AmountChange, FinancialPerformance } from '@monvora/shared';
import { Dec, toScale, type Decimal } from './decimal.js';

/** `count` calendar months ending with `last` ('YYYY-MM'), oldest first. */
export function monthKeys(last: string, count: number): string[] {
  const [y, m] = last.split('-').map(Number) as [number, number];
  const keys: string[] = [];
  for (let back = count - 1; back >= 0; back -= 1) {
    const d = new Date(Date.UTC(y, m - 1 - back, 1));
    keys.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return keys;
}

/** current − previous, and the relative change when there is something to compare with. */
export function amountChange(current: string, previous: string): AmountChange {
  const diff = new Dec(current).minus(previous);
  const base = new Dec(previous);
  return {
    amount: toScale(diff),
    percent: base.isZero() ? null : diff.dividedBy(base.abs()).toNumber(),
  };
}

/** Share of income kept (net ÷ income); null without income. */
export function savingsRate(income: string, net: string): number | null {
  const i = new Dec(income);
  return i.lessThanOrEqualTo(0) ? null : new Dec(net).dividedBy(i).toNumber();
}

interface MonthLike {
  month: string;
  income: string;
  expenses: string;
  net: string;
  partial: boolean;
}

/**
 * Totals and averages over the complete months since the first one with any
 * income or expense (months before someone started tracking aren't zeros).
 */
export function financialPerformance(
  months: readonly MonthLike[],
  firstActiveMonth: string | null,
): FinancialPerformance {
  const complete = firstActiveMonth
    ? months.filter((m) => !m.partial && m.month >= firstActiveMonth)
    : [];
  const total = (pick: (m: MonthLike) => string) =>
    complete.reduce<Decimal>((s, m) => s.plus(pick(m)), new Dec(0));
  const income = total((m) => m.income);
  const expenses = total((m) => m.expenses);
  const net = income.minus(expenses);
  const n = complete.length;
  const average = (d: Decimal) => (n === 0 ? null : toScale(d.dividedBy(n)));
  let best: MonthLike | null = null;
  let worst: MonthLike | null = null;
  for (const m of complete) {
    if (!best || new Dec(m.net).greaterThan(best.net)) best = m;
    if (!worst || new Dec(m.net).lessThan(worst.net)) worst = m;
  }
  return {
    monthsWithData: n,
    totalIncome: toScale(income),
    totalExpenses: toScale(expenses),
    totalNet: toScale(net),
    averageIncome: average(income),
    averageExpenses: average(expenses),
    averageNet: average(net),
    savingsRate: savingsRate(toScale(income), toScale(net)),
    bestMonth: best ? { month: best.month, net: toScale(best.net) } : null,
    worstMonth: worst && n > 1 ? { month: worst.month, net: toScale(worst.net) } : null,
    positiveMonths: complete.filter((m) => new Dec(m.net).greaterThan(0)).length,
  };
}
