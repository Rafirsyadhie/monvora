import { z } from 'zod';
import type { CurrencyCode } from './currency.js';

/** How many months of history to show. */
export const ANALYTICS_RANGES = [6, 12, 24] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];

/** A calendar month, 'YYYY-MM'. */
export const isoMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use a month like 2026-11.');

export const analyticsQuerySchema = z
  .object({
    months: z.coerce
      .number()
      .refine((n) => (ANALYTICS_RANGES as readonly number[]).includes(n), 'Use 6, 12 or 24.')
      .default(12),
    /** The month to break down and compare; defaults to the current month. */
    month: isoMonthSchema.optional(),
  })
  .strict();
export type AnalyticsQuery = z.infer<typeof analyticsQuerySchema>;

/** Income and expenses of one calendar month, in the base currency. Transfers excluded. */
export interface MonthTotals {
  month: string;
  income: string;
  expenses: string;
  /** income − expenses. */
  net: string;
  /** net ÷ income, 0–1 (negative when spending exceeds income); null without income. */
  savingsRate: number | null;
  /** Income and expense transactions. */
  transactionCount: number;
  /** Left out of the totals for lack of an exchange rate. */
  unconvertedCount: number;
  /** The current month, still running. */
  partial: boolean;
}

/** A change between two amounts; `percent` is null when the earlier amount is zero. */
export interface AmountChange {
  amount: string;
  percent: number | null;
}

export interface CategoryBreakdownItem {
  /** Top-level category; subcategories are rolled up. */
  categoryId: string;
  name: string;
  amount: string;
  /** Share of the month's spending, 0–1. */
  share: number;
  count: number;
  /** The same category in the comparison period. */
  previous: string;
  change: AmountChange;
}

export interface TopCategory {
  categoryId: string;
  name: string;
  /** Spending over the whole range. */
  total: string;
  /** Share of all spending in the range, 0–1. */
  share: number;
  /** Average over the complete months since tracking started; null before the first one. */
  monthlyAverage: string | null;
  /** Spending per month, aligned with `months`. */
  series: string[];
}

export interface FinancialPerformance {
  /** Complete months from the first one with any income or expense. */
  monthsWithData: number;
  totalIncome: string;
  totalExpenses: string;
  totalNet: string;
  averageIncome: string | null;
  averageExpenses: string | null;
  averageNet: string | null;
  /** Over the complete months; null without income. */
  savingsRate: number | null;
  bestMonth: { month: string; net: string } | null;
  worstMonth: { month: string; net: string } | null;
  /** Complete months where income exceeded expenses. */
  positiveMonths: number;
}

export interface AnalyticsDto {
  currency: CurrencyCode;
  today: string;
  range: AnalyticsRange;
  /** Oldest first; the last one is the current month (`partial`). */
  months: MonthTotals[];
  /** The month that is broken down, compared with the one before. */
  focus: {
    month: string;
    from: string;
    to: string;
    partial: boolean;
    income: string;
    expenses: string;
    net: string;
    /** The month before; cut to the same day while the focus month is still running. */
    previous: {
      month: string;
      from: string;
      to: string;
      income: string;
      expenses: string;
      net: string;
    };
    changes: { income: AmountChange; expenses: AmountChange; net: AmountChange };
    /** Spending by top-level category, largest first; then categories spent on only last time. */
    categories: CategoryBreakdownItem[];
  };
  /** The five largest spending categories over the range. */
  topCategories: TopCategory[];
  performance: FinancialPerformance;
  /** Transactions in the range left out of the totals for lack of an exchange rate. */
  unconvertedCount: number;
}
