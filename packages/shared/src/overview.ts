import { z } from 'zod';
import type { AccountDto, AccountsSummary } from './account.js';
import type { BudgetDto } from './budget.js';
import type { CurrencyCode } from './currency.js';
import { isoDateSchema } from './date-schema.js';
import { DATE_PRESETS, daysBetween } from './dates.js';
import type { TransactionType } from './enums.js';
import type { EarmarkSummary, GoalDto } from './goal.js';
import type { NetWorthSnapshot } from './networth.js';
import type { TransactionDto } from './transaction.js';

export const OVERVIEW_PERIODS = [...DATE_PRESETS, 'custom'] as const;
export type OverviewPeriod = (typeof OVERVIEW_PERIODS)[number];

export const OVERVIEW_PERIOD_LABELS: Record<OverviewPeriod, string> = {
  week: 'This week',
  month: 'This month',
  last_month: 'Last month',
  year: 'This year',
  custom: 'Custom',
};

/** Longest custom range, to keep the query bounded. */
export const MAX_OVERVIEW_DAYS = 366 * 5;

export const overviewQuerySchema = z
  .object({
    period: z.enum(OVERVIEW_PERIODS).default('month'),
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
  })
  .superRefine((v, ctx) => {
    if (v.period !== 'custom') return;
    if (!v.from) ctx.addIssue({ code: 'custom', path: ['from'], message: 'Choose a start date.' });
    if (!v.to) ctx.addIssue({ code: 'custom', path: ['to'], message: 'Choose an end date.' });
    if (v.from && v.to) {
      if (v.to < v.from) {
        ctx.addIssue({
          code: 'custom',
          path: ['to'],
          message: 'The end date is before the start.',
        });
      } else if (daysBetween(v.from, v.to) >= MAX_OVERVIEW_DAYS) {
        ctx.addIssue({
          code: 'custom',
          path: ['to'],
          message: 'Choose a range of five years or less.',
        });
      }
    }
  });
export type OverviewQuery = z.infer<typeof overviewQuerySchema>;

/** Money in, money out and what's left, in the base currency. Transfers excluded. */
export interface OverviewStatement {
  income: string;
  expenses: string;
  /** income − expenses. */
  net: string;
  /** Income and expense transactions. */
  transactionCount: number;
  transferCount: number;
  /** Left out of the totals because they have no conversion. */
  unconvertedCount: number;
}

export interface CategorySpending {
  /** Top-level category; spending in its subcategories is included. */
  categoryId: string;
  name: string;
  amount: string;
  /** Share of all spending in the period, 0–1 (for bar lengths). */
  share: number;
  count: number;
}

/** Something due soon: a recurring date, or a debt payment. */
export interface UpcomingItem {
  date: string;
  label: string;
  type: TransactionType;
  /** The scheduled amount; a debt shows its minimum payment (null if unknown). */
  amount: string | null;
  currency: CurrencyCode;
  confirmFirst: boolean;
  /** Where to go for details. */
  href: string;
  kind: 'recurring' | 'debt';
}

/**
 * Spending added up day by day, for this period and the one before (in full),
 * so the two can be compared by day number. Base currency, transfers excluded.
 */
export interface SpendingPace {
  /** Days in this period. */
  days: number;
  /** Total spent by the end of each day so far, day 1 first (empty before the period starts). */
  current: string[];
  /** The previous period, every day. */
  previous: string[];
  previousFrom: string;
  previousTo: string;
}

/** Recurring expenses and debt payments due in the next 7 days, in the base currency. */
export interface DueSoon {
  total: string;
  count: number;
  /** Counted but not added: debts without a minimum payment, amounts without a rate. */
  unpricedCount: number;
  next: { date: string; label: string } | null;
}

/** Periods longer than this get no pace (a year is the longest preset). */
export const MAX_PACE_DAYS = 400;

export interface OverviewDto {
  period: OverviewPeriod;
  from: string;
  to: string;
  /** Today in the user's time zone. */
  today: string;
  currency: CurrencyCode;
  statement: OverviewStatement;
  /**
   * The same length of time just before, for comparison. While the current
   * period is still running it's cut to the same point (`partial`).
   */
  previous: {
    from: string;
    to: string;
    partial: boolean;
    income: string;
    expenses: string;
    net: string;
    /** This period minus the previous one (negative: less than before). */
    incomeChange: string;
    expensesChange: string;
  };
  spending: {
    total: string;
    /** Largest first, at most six. */
    categories: CategorySpending[];
    /** Everything after the top six, if any. */
    other: { amount: string; share: number; count: number; categoryCount: number } | null;
  };
  /** Active budgets in their current period, most urgent first. */
  budgets: BudgetDto[];
  accounts: { summary: AccountsSummary; list: AccountDto[] };
  /** The latest transactions up to today, whatever the period. */
  recent: TransactionDto[];
  /** Whether anything has ever been recorded (for first-run guidance). */
  hasTransactions: boolean;
  /** Recurring dates and debt payments due in the next 7 days, soonest first (at most 8). */
  upcoming: UpcomingItem[];
  /** The total of what's due in those 7 days (all of it, not only the first 8). */
  dueSoon: DueSoon;
  /** Day-by-day spending against the previous period; null for very long custom ranges. */
  pace: SpendingPace | null;
  /** Recurring dates waiting for "Confirm first". */
  pendingConfirmations: number;
  /** Active goals, soonest target first (at most 3). */
  goals: GoalDto[];
  /** Money set aside for goals, as part of (never on top of) assets. */
  earmarks: EarmarkSummary;
  /** Accounts plus estimated assets, minus what's owed. */
  netWorth: NetWorthSnapshot;
}
