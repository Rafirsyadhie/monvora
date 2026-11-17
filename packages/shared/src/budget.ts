import { z } from 'zod';
import type { CurrencyCode } from './currency.js';
import { isoDateSchema } from './date-schema.js';
import { BUDGET_PERIODS, type BudgetPeriod } from './enums.js';
import { positiveAmount } from './money.js';

export const BUDGET_PERIOD_LABELS: Record<BudgetPeriod, string> = {
  week: 'Weekly',
  month: 'Monthly',
  year: 'Yearly',
  custom: 'One-off',
};

export const ALERT_THRESHOLDS = [50, 75, 80, 90, 100] as const;

const name = z
  .string()
  .trim()
  .min(1, 'Give the budget a name.')
  .max(60, 'Use 60 characters or fewer.');
const categoryIds = z
  .array(z.uuid())
  .min(1, 'Choose at least one category.')
  .max(50, 'Choose 50 categories or fewer.')
  .refine((ids) => new Set(ids).size === ids.length, 'Each category can be chosen once.');
const alertThreshold = z.number().int().min(50).max(100);

export const createBudgetSchema = z
  .object({
    name,
    period: z.enum(BUDGET_PERIODS),
    /**
     * Recurring budgets: any day in the first period (defaults to today).
     * Custom budgets: the first day of the range.
     */
    startDate: isoDateSchema.optional(),
    /** Custom budgets only: the last day of the range. */
    endDate: isoDateSchema.optional(),
    categoryIds,
    amount: positiveAmount,
    alertThreshold: alertThreshold.default(80),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.period === 'custom') {
      if (!v.startDate)
        ctx.addIssue({ code: 'custom', path: ['startDate'], message: 'Choose a start date.' });
      if (!v.endDate)
        ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'Choose an end date.' });
      if (v.startDate && v.endDate && v.endDate < v.startDate) {
        ctx.addIssue({
          code: 'custom',
          path: ['endDate'],
          message: 'The end date is before the start.',
        });
      }
    } else if (v.endDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'Only one-off budgets have an end date.',
      });
    }
  });
export type CreateBudgetInput = z.infer<typeof createBudgetSchema>;

/**
 * A changed `amount` applies from the current period on (earlier periods keep
 * their limit). The repeat period of a budget can't change; dates can only
 * change on one-off budgets.
 */
export const updateBudgetSchema = z
  .object({
    name: name.optional(),
    categoryIds: categoryIds.optional(),
    amount: positiveAmount.optional(),
    alertThreshold: alertThreshold.optional(),
    startDate: isoDateSchema.optional(),
    endDate: isoDateSchema.optional(),
    version: z.number().int().positive(),
  })
  .strict()
  .refine((v) => !v.startDate || !v.endDate || v.endDate >= v.startDate, {
    path: ['endDate'],
    message: 'The end date is before the start.',
  });
export type UpdateBudgetInput = z.infer<typeof updateBudgetSchema>;

/** Which period to look at: the one containing `date` (default today). */
export const budgetQuerySchema = z.object({ date: isoDateSchema.optional() });

export type BudgetStatusCode = 'on_track' | 'spending_fast' | 'near_limit' | 'over';
export type BudgetPeriodState = 'past' | 'current' | 'upcoming';

export interface BudgetPeriodView {
  start: string;
  end: string;
  state: BudgetPeriodState;
  limit: string;
  spent: string;
  /** limit − spent; negative when over. */
  remaining: string;
  /** spent ÷ limit, for display. */
  used: number;
  /** Share of the period passed, 0–1 (the pace tick). */
  elapsed: number;
  daysTotal: number;
  /** Including today; 0 once over. */
  daysLeft: number;
  status: BudgetStatusCode;
  /** At the current pace, spending by the end of the period. */
  projected: string | null;
  /** Left to spend per remaining day. */
  dailyAllowance: string | null;
  transactionCount: number;
}

export interface BudgetCategoryRef {
  id: string;
  name: string;
  parentName: string | null;
  archived: boolean;
}

export interface BudgetDto {
  id: string;
  name: string;
  period: BudgetPeriod;
  startDate: string;
  endDate: string | null;
  currency: CurrencyCode;
  alertThreshold: number;
  categories: BudgetCategoryRef[];
  archivedAt: string | null;
  version: number;
  createdAt: string;
  /** The period containing today (or the first one, if the budget hasn't started). */
  current: BudgetPeriodView;
}

export interface BudgetLimitChange {
  effectiveFrom: string;
  amount: string;
}

export interface BudgetDetail extends BudgetDto {
  /** The period asked for (`?date=`), kept between the first and current period. */
  selected: BudgetPeriodView;
  previous: { start: string; end: string } | null;
  next: { start: string; end: string } | null;
  /** Up to 12 periods, newest first, ending with the current one. */
  history: BudgetPeriodView[];
  limits: BudgetLimitChange[];
}

/** This month across active monthly budgets. */
export interface MonthlyBudgetSummary {
  start: string;
  end: string;
  limit: string;
  spent: string;
  /** limit − spent; negative when over. */
  remaining: string;
  count: number;
}

export interface BudgetList {
  budgets: BudgetDto[];
  monthly: MonthlyBudgetSummary | null;
  /** Today in the user's time zone, which "current" is based on. */
  today: string;
}
