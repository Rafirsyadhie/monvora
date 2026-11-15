import {
  addDays,
  addMonths,
  dayOfWeek,
  daysBetween,
  endOfMonth,
  startOfMonth,
  startOfWeek,
  startOfYear,
  type BudgetPeriod,
  type IsoDate,
} from '@monvora/shared';
import { Dec, toScale } from './decimal.js';

/** When a budget runs. Weekly budgets keep the weekday they started on. */
export interface BudgetSchedule {
  period: BudgetPeriod;
  startDate: IsoDate;
  /** Custom ranges only. */
  endDate: IsoDate | null;
}

export interface PeriodRange {
  start: IsoDate;
  end: IsoDate;
}

/** The budget period that contains `date` (custom budgets have just one). */
export function periodContaining(schedule: BudgetSchedule, date: IsoDate): PeriodRange {
  switch (schedule.period) {
    case 'week': {
      const start = startOfWeek(date, dayOfWeek(schedule.startDate));
      return { start, end: addDays(start, 6) };
    }
    case 'month':
      return { start: startOfMonth(date), end: endOfMonth(date) };
    case 'year':
      return { start: startOfYear(date), end: `${date.slice(0, 4)}-12-31` };
    case 'custom':
      if (!schedule.endDate) throw new Error('A custom budget needs an end date');
      return { start: schedule.startDate, end: schedule.endDate };
  }
}

/** The period `steps` periods before (negative) or after (positive) `range`. */
export function shiftPeriod(
  schedule: BudgetSchedule,
  range: PeriodRange,
  steps: number,
): PeriodRange {
  switch (schedule.period) {
    case 'week':
      return { start: addDays(range.start, 7 * steps), end: addDays(range.end, 7 * steps) };
    case 'month': {
      const start = addMonths(range.start, steps);
      return { start, end: endOfMonth(start) };
    }
    case 'year': {
      const start = addMonths(range.start, 12 * steps);
      return { start, end: `${start.slice(0, 4)}-12-31` };
    }
    case 'custom':
      return range;
  }
}

/**
 * Periods from the one containing `date` back to the budget's first period,
 * newest first, at most `count`.
 */
export function recentPeriods(
  schedule: BudgetSchedule,
  date: IsoDate,
  count: number,
): PeriodRange[] {
  const first = periodContaining(schedule, schedule.startDate);
  if (schedule.period === 'custom') return [first];
  let range = periodContaining(schedule, date < first.start ? first.start : date);
  const periods: PeriodRange[] = [];
  while (periods.length < count && range.start >= first.start) {
    periods.push(range);
    range = shiftPeriod(schedule, range, -1);
  }
  return periods;
}

export interface LimitVersion {
  effectiveFrom: IsoDate;
  amount: string;
}

/** The limit a period uses: the latest one in effect on its first day. */
export function limitFor(limits: readonly LimitVersion[], periodStart: IsoDate): string {
  if (limits.length === 0) throw new Error('A budget needs at least one limit');
  const sorted = [...limits].sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? -1 : 1));
  let chosen = sorted[0]!;
  for (const limit of sorted) {
    if (limit.effectiveFrom <= periodStart) chosen = limit;
  }
  return chosen.amount;
}

export type BudgetStatus = 'on_track' | 'spending_fast' | 'near_limit' | 'over';
export type PeriodState = 'past' | 'current' | 'upcoming';

export interface BudgetProgress {
  limit: string;
  spent: string;
  /** limit − spent; negative when over. */
  remaining: string;
  /** spent ÷ limit, for display only. */
  used: number;
  /** Share of the period that has passed (today counts as passed), 0–1. */
  elapsed: number;
  daysTotal: number;
  /** Days left including today; 0 once the period is over. */
  daysLeft: number;
  state: PeriodState;
  status: BudgetStatus;
  /** Spending by the end of the period at the current pace (current periods only). */
  projected: string | null;
  /** What can still be spent per day for the rest of the period (current, not over). */
  dailyAllowance: string | null;
}

/** How far ahead of an even pace counts as spending fast. */
export const PACE_MARGIN = 0.1;

/**
 * Where a budget stands. Status rules, in order:
 * over (spent > limit) · near limit (spent ≥ threshold % of limit) ·
 * spending fast (current period, used share more than 10 points ahead of the
 * share of time passed) · on track.
 */
export function budgetProgress(input: {
  limit: string;
  spent: string;
  range: PeriodRange;
  today: IsoDate;
  /** Percent, 50–100. */
  alertThreshold: number;
}): BudgetProgress {
  const limit = new Dec(input.limit);
  const spent = new Dec(input.spent);
  const remaining = limit.minus(spent);
  const { start, end } = input.range;
  const daysTotal = daysBetween(start, end) + 1;

  const state: PeriodState =
    input.today < start ? 'upcoming' : input.today > end ? 'past' : 'current';
  const daysPassed =
    state === 'upcoming' ? 0 : state === 'past' ? daysTotal : daysBetween(start, input.today) + 1;
  const elapsed = daysPassed / daysTotal;
  const daysLeft = daysTotal - daysPassed + (state === 'current' ? 1 : 0);
  const usedRatio = spent.dividedBy(limit);

  let status: BudgetStatus = 'on_track';
  if (spent.greaterThan(limit)) status = 'over';
  else if (spent.greaterThanOrEqualTo(limit.times(input.alertThreshold).dividedBy(100))) {
    status = 'near_limit';
  } else if (state === 'current' && usedRatio.greaterThan(elapsed + PACE_MARGIN)) {
    status = 'spending_fast';
  }

  return {
    limit: toScale(limit),
    spent: toScale(spent),
    remaining: toScale(remaining),
    used: usedRatio.toNumber(),
    elapsed,
    daysTotal,
    daysLeft,
    state,
    status,
    projected: state === 'current' ? toScale(spent.dividedBy(elapsed)) : null,
    dailyAllowance:
      state === 'current' && remaining.greaterThan(0)
        ? toScale(remaining.dividedBy(daysLeft))
        : null,
  };
}
