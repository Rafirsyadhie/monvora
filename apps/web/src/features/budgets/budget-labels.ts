import type { BudgetCategoryRef, BudgetPeriod } from '@monvora/shared';
import { formatDate, formatRange } from '@/lib/dates';

/** "November 2026", "2026", or a date range for weeks and one-off budgets. */
export function periodLabel(
  period: BudgetPeriod,
  range: { start: string; end: string },
  dateLocale: string,
): string {
  if (period === 'month') return formatDate(range.start, dateLocale, 'month');
  if (period === 'year') return range.start.slice(0, 4);
  return formatRange(range.start, range.end, dateLocale);
}

export const PER_PERIOD: Record<BudgetPeriod, string> = {
  week: 'per week',
  month: 'per month',
  year: 'per year',
  custom: 'in total',
};

export function categoryNames(categories: readonly BudgetCategoryRef[]): string {
  return categories.map((c) => (c.parentName ? `${c.parentName} › ${c.name}` : c.name)).join(', ');
}
