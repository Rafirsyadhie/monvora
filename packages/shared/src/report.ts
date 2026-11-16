import { z } from 'zod';
import type { AccountClass, AccountKind } from './enums.js';
import { isoMonthSchema, type AmountChange } from './analytics.js';
import type { BudgetStatusCode } from './budget.js';
import type { CurrencyCode } from './currency.js';
import type { GoalStatus } from './goal.js';

export const REPORT_PERIODS = ['month', 'year'] as const;
export type ReportPeriod = (typeof REPORT_PERIODS)[number];

export const reportQuerySchema = z
  .object({
    period: z.enum(REPORT_PERIODS).default('month'),
    /** For monthly reports; defaults to the current month. */
    month: isoMonthSchema.optional(),
    /** For yearly reports; defaults to the current year. */
    year: z.coerce.number().int().min(2000, 'Use 2000 or later.').max(2100).optional(),
  })
  .strict();
export type ReportQuery = z.infer<typeof reportQuerySchema>;

export interface ReportCategoryLine {
  /** Top-level category; subcategories are rolled up. */
  categoryId: string;
  name: string;
  amount: string;
  /** Share of the period's total of this kind, 0–1. */
  share: number;
  count: number;
}

export interface ReportMonthLine {
  month: string;
  income: string;
  expenses: string;
  net: string;
  savingsRate: number | null;
}

export interface ReportAccountLine {
  id: string;
  name: string;
  kind: AccountKind;
  class: AccountClass;
  currency: CurrencyCode;
  /** Balance at the end of the day before the period (signed; negative when owed). */
  opening: string;
  /** Balance at the end of the period (today's balance while it is running). */
  closing: string;
  change: string;
  archived: boolean;
}

export interface ReportBudgetLine {
  id: string;
  name: string;
  start: string;
  end: string;
  limit: string;
  spent: string;
  remaining: string;
  used: number;
  status: BudgetStatusCode;
}

export interface ReportGoalLine {
  id: string;
  name: string;
  currency: CurrencyCode;
  targetAmount: string;
  targetDate: string | null;
  /** Set aside now. */
  allocated: string;
  /** Set aside minus taken out during the period. */
  movedInPeriod: string;
  progress: number;
  status: GoalStatus;
}

export interface ReportDebtLine {
  accountId: string;
  name: string;
  currency: CurrencyCode;
  /** Everything paid in during the period. */
  paid: string;
  interest: string;
  fees: string;
  /** interest + fees. */
  charges: string;
  /** paid − interest − fees: what reduced the debt. */
  principal: string;
  /** Owed at the end of the period (positive). */
  outstanding: string;
}

export interface ReportExpenseLine {
  id: string;
  date: string;
  description: string;
  category: string | null;
  account: string;
  amount: string;
  currency: CurrencyCode;
  /** In the base currency; null without a rate. */
  baseAmount: string | null;
}

export interface ReportDto {
  period: ReportPeriod;
  /** 'YYYY-MM' for months, 'YYYY' for years. */
  key: string;
  from: string;
  to: string;
  today: string;
  /** The period is still running: figures are to date. */
  partial: boolean;
  generatedAt: string;
  currency: CurrencyCode;
  owner: string;
  summary: {
    income: string;
    expenses: string;
    net: string;
    savingsRate: number | null;
    transactionCount: number;
    transferCount: number;
    unconvertedCount: number;
  };
  /** The period before; cut to the same point while this one is running. */
  previous: {
    from: string;
    to: string;
    partial: boolean;
    income: string;
    expenses: string;
    net: string;
    changes: { income: AmountChange; expenses: AmountChange; net: AmountChange };
  };
  income: ReportCategoryLine[];
  expenses: ReportCategoryLine[];
  /** Yearly reports: each month of the year (later months stay at zero). */
  months: ReportMonthLine[] | null;
  accounts: ReportAccountLine[];
  netWorth: {
    start: { date: string; net: string };
    end: { date: string; net: string };
    change: string;
    /** Items left out for lack of an exchange rate, at either date. */
    missingRates: number;
  };
  budgets: ReportBudgetLine[];
  goals: ReportGoalLine[];
  debts: ReportDebtLine[];
  /** The ten largest expenses, by base amount. */
  largestExpenses: ReportExpenseLine[];
}
