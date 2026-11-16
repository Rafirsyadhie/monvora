import { INSIGHT_RULES, type AmountChange, type MonthAmount } from '@monvora/shared';
import { amountChange } from './analytics.js';
import { Dec, toScale, type Decimal } from './decimal.js';

/** A complete month's totals in the base currency (transfers excluded). */
export interface InsightMonth {
  month: string;
  income: string;
  expenses: string;
}

const sum = (values: readonly string[]) => values.reduce<Decimal>((s, v) => s.plus(v), new Dec(0));
const avg = (values: readonly string[]) =>
  values.length ? sum(values).dividedBy(values.length) : new Dec(0);

/** The median of decimal amounts (the mean of the middle two for an even count). */
export function median(values: readonly string[]): string {
  if (values.length === 0) return '0.0000';
  const sorted = [...values].sort((a, b) => new Dec(a).comparedTo(b));
  const mid = Math.floor(sorted.length / 2);
  return toScale(
    sorted.length % 2
      ? new Dec(sorted[mid]!)
      : new Dec(sorted[mid - 1]!).plus(sorted[mid]!).dividedBy(2),
  );
}

/** Average monthly spending over months, the yardstick for "worth mentioning". */
export function averageSpending(months: readonly InsightMonth[]): string {
  return toScale(avg(months.map((m) => m.expenses)));
}

const worthIt = (change: Decimal, yardstick: string) =>
  change.abs().greaterThanOrEqualTo(new Dec(yardstick).times(INSIGHT_RULES.minShareOfSpending));

export interface ChangeFinding {
  month: string;
  amount: string;
  average: string;
  change: AmountChange;
  history: MonthAmount[];
}

function compare(last: MonthAmount, prior: MonthAmount[]): ChangeFinding {
  const average = toScale(avg(prior.map((p) => p.amount)));
  return {
    month: last.month,
    amount: toScale(last.amount),
    average,
    change: amountChange(last.amount, average),
    history: prior,
  };
}

/**
 * Total spending in the last complete month against the average of the three
 * before it. Needs those four months; fires at ±15%.
 */
export function spendingChange(months: readonly InsightMonth[]): ChangeFinding | null {
  const n = INSIGHT_RULES.spendingChange.months;
  if (months.length < n + 1) return null;
  const last = months.at(-1)!;
  const prior = months.slice(-(n + 1), -1);
  const f = compare(
    { month: last.month, amount: last.expenses },
    prior.map((m) => ({ month: m.month, amount: m.expenses })),
  );
  if (new Dec(f.average).isZero() || f.change.percent === null) return null;
  if (Math.abs(f.change.percent) < INSIGHT_RULES.spendingChange.minRatio) return null;
  return worthIt(new Dec(f.change.amount), f.average) ? f : null;
}

/** Income in the last complete month 20% or more below the three before, each with income. */
export function incomeDrop(months: readonly InsightMonth[]): ChangeFinding | null {
  const n = INSIGHT_RULES.incomeDrop.months;
  if (months.length < n + 1) return null;
  const last = months.at(-1)!;
  const prior = months.slice(-(n + 1), -1);
  if (prior.some((m) => new Dec(m.income).lessThanOrEqualTo(0))) return null;
  const f = compare(
    { month: last.month, amount: last.income },
    prior.map((m) => ({ month: m.month, amount: m.income })),
  );
  return f.change.percent !== null && f.change.percent <= -INSIGHT_RULES.incomeDrop.minRatio
    ? f
    : null;
}

export interface CategoryMonths {
  id: string;
  name: string;
  /** Spending per month ('YYYY-MM' → amount). */
  amounts: Record<string, string>;
}

/**
 * Categories whose spending last month moved 25% or more from their average
 * of the three months before, when they had spending in at least two of them
 * and the change is a meaningful share of monthly spending. Largest first.
 */
export function categoryChanges(
  last: string,
  prior: readonly string[],
  categories: readonly CategoryMonths[],
  yardstick: string,
): (ChangeFinding & { category: { id: string; name: string } })[] {
  const out: (ChangeFinding & { category: { id: string; name: string } })[] = [];
  for (const c of categories) {
    const history = prior.map((month) => ({ month, amount: toScale(c.amounts[month] ?? '0') }));
    const withSpending = history.filter((h) => new Dec(h.amount).greaterThan(0)).length;
    if (withSpending < INSIGHT_RULES.categoryChange.minMonthsWithSpending) continue;
    const f = compare({ month: last, amount: c.amounts[last] ?? '0' }, history);
    if (
      f.change.percent === null ||
      Math.abs(f.change.percent) < INSIGHT_RULES.categoryChange.minRatio
    )
      continue;
    if (!worthIt(new Dec(f.change.amount), yardstick)) continue;
    out.push({ ...f, category: { id: c.id, name: c.name } });
  }
  return out.sort((a, b) =>
    new Dec(b.change.amount).abs().comparedTo(new Dec(a.change.amount).abs()),
  );
}

/** Complete months in a row (ending last month) with more spending than income; two or more. */
export function cashFlowStreak(months: readonly InsightMonth[]) {
  const streak: { month: string; income: string; expenses: string; net: string }[] = [];
  for (let i = months.length - 1; i >= 0; i -= 1) {
    const m = months[i]!;
    const net = new Dec(m.income).minus(m.expenses);
    if (!net.lessThan(0)) break;
    streak.unshift({
      month: m.month,
      income: toScale(m.income),
      expenses: toScale(m.expenses),
      net: toScale(net),
    });
  }
  if (streak.length < INSIGHT_RULES.cashFlowStreak.months) return null;
  return { months: streak, totalNet: toScale(sum(streak.map((s) => s.net))) };
}

export interface ExpenseRow {
  id: string;
  date: string;
  description: string;
  amount: string;
  categoryId: string;
  categoryName: string;
}

/**
 * Recent expenses at least three times their category's median over the
 * history window, when the category has five or more expenses to compare
 * with and the amount matters. Largest multiple first.
 */
export function largeExpenses(
  recent: readonly ExpenseRow[],
  history: ReadonlyMap<string, readonly string[]>,
  yardstick: string,
) {
  const rule = INSIGHT_RULES.largeExpense;
  const out: { row: ExpenseRow; median: string; multiple: number; historyCount: number }[] = [];
  for (const row of recent) {
    const past = history.get(row.categoryId) ?? [];
    if (past.length < rule.minHistory) continue;
    const m = median(past);
    if (new Dec(m).lessThanOrEqualTo(0)) continue;
    const multiple = new Dec(row.amount).dividedBy(m).toNumber();
    if (multiple < rule.multiple) continue;
    if (
      !new Dec(row.amount).greaterThanOrEqualTo(
        new Dec(yardstick).times(INSIGHT_RULES.minShareOfSpending),
      )
    )
      continue;
    out.push({ row, median: m, multiple, historyCount: past.length });
  }
  return out.sort((a, b) => b.multiple - a.multiple);
}

export interface PaymentRow {
  /** Normalised description (lower case, single spaces). */
  key: string;
  description: string;
  categoryId: string;
  categoryName: string;
  month: string;
  date: string;
  amount: string;
}

/**
 * Payments that look regular: the same description and category exactly once
 * in each of the given months, with amounts within 10% of their average, and
 * not already covered by a recurring rule.
 */
export function possibleSubscriptions(
  rows: readonly PaymentRow[],
  months: readonly string[],
  covered: ReadonlySet<string>,
) {
  const groups = new Map<string, PaymentRow[]>();
  for (const r of rows) {
    if (!r.key || covered.has(r.key)) continue;
    const k = `${r.key}|${r.categoryId}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const out: {
    description: string;
    category: { id: string; name: string };
    occurrences: { month: string; date: string; amount: string }[];
    averageAmount: string;
  }[] = [];
  for (const list of groups.values()) {
    // Exactly one payment in each month: several a month (meals, rides) isn't a subscription.
    const perMonth = months.map((m) => list.filter((r) => r.month === m));
    if (perMonth.some((p) => p.length !== 1)) continue;
    const firstPerMonth = perMonth.map((p) => p[0]);
    if (firstPerMonth.some((r) => !r)) continue;
    const amounts = firstPerMonth.map((r) => r!.amount);
    const average = avg(amounts);
    const within = amounts.every((a) =>
      new Dec(a)
        .minus(average)
        .abs()
        .lessThanOrEqualTo(average.times(INSIGHT_RULES.subscription.tolerance)),
    );
    if (!within) continue;
    const first = firstPerMonth[0]!;
    out.push({
      description: first.description,
      category: { id: first.categoryId, name: first.categoryName },
      occurrences: firstPerMonth.map((r) => ({
        month: r!.month,
        date: r!.date,
        amount: toScale(r!.amount),
      })),
      averageAmount: toScale(average),
    });
  }
  return out.sort((a, b) => new Dec(b.averageAmount).comparedTo(a.averageAmount));
}

/** Scheduled outflows above what's available now: how much is missing. */
export function cashShortfall(
  available: string,
  items: readonly { date: string; label: string; amount: string }[],
) {
  if (items.length === 0) return null;
  const outflows = sum(items.map((i) => i.amount));
  if (!outflows.greaterThan(available)) return null;
  return {
    available: toScale(available),
    outflows: toScale(outflows),
    shortfall: toScale(outflows.minus(available)),
    items: [...items]
      .sort((a, b) => (a.date < b.date ? -1 : 1))
      .map((i) => ({ ...i, amount: toScale(i.amount) })),
  };
}
