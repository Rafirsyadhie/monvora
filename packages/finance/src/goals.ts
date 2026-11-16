import { addMonths, type IsoDate } from '@monvora/shared';
import { Dec, toScale } from './decimal.js';

export interface GoalProgress {
  /** target − set aside, never below zero. */
  remaining: string;
  /** set aside ÷ target, 0–1 (display only). */
  progress: number;
  achieved: boolean;
  /** Whole months until the target date, at least 1; null without a date or once passed. */
  monthsLeft: number | null;
  /** remaining ÷ monthsLeft: what to set aside each month to make the date. */
  monthlyNeeded: string | null;
  /** The target date has passed and the goal isn't reached. */
  overdue: boolean;
}

/** Whole calendar months from `from` to `to` (how many times you can add a month and stay on or before `to`). */
export function wholeMonthsBetween(from: IsoDate, to: IsoDate): number {
  let months = 0;
  while (addMonths(from, months + 1) <= to) months += 1;
  return months;
}

/**
 * Where a savings goal stands. Goals earmark money already held, so this only
 * compares what's set aside with the target; it never touches balances.
 */
export function goalProgress(input: {
  target: string;
  allocated: string;
  targetDate: IsoDate | null;
  today: IsoDate;
}): GoalProgress {
  const target = new Dec(input.target);
  const allocated = new Dec(input.allocated);
  const remaining = Dec.max(target.minus(allocated), 0);
  const achieved = allocated.greaterThanOrEqualTo(target);
  const progress = Math.min(Math.max(allocated.dividedBy(target).toNumber(), 0), 1);

  if (achieved || !input.targetDate) {
    return {
      remaining: toScale(remaining),
      progress,
      achieved,
      monthsLeft: null,
      monthlyNeeded: null,
      overdue: false,
    };
  }
  if (input.targetDate < input.today) {
    return {
      remaining: toScale(remaining),
      progress,
      achieved,
      monthsLeft: null,
      monthlyNeeded: null,
      overdue: true,
    };
  }
  const monthsLeft = Math.max(1, wholeMonthsBetween(input.today, input.targetDate));
  return {
    remaining: toScale(remaining),
    progress,
    achieved,
    monthsLeft,
    monthlyNeeded: toScale(remaining.dividedBy(monthsLeft)),
    overdue: false,
  };
}
