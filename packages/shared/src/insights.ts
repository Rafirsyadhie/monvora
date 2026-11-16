import type { AmountChange } from './analytics.js';
import type { CurrencyCode } from './currency.js';

/**
 * Deterministic, rule-based insights. Every one is computed from recorded
 * data with fixed thresholds (below), says what it's based on, and links to
 * the transactions behind it. No rule runs without enough history.
 */
export const INSIGHT_RULES = {
  /** A category's spending last month against its average of the 3 months before. */
  categoryChange: { minRatio: 0.25, minMonthsWithSpending: 2 },
  /** Total spending last month against the 3 months before. */
  spendingChange: { minRatio: 0.15, months: 3 },
  /** Income last month at least this far below the 3 months before (each with income). */
  incomeDrop: { minRatio: 0.2, months: 3 },
  /** Spending above income for this many complete months in a row, or more. */
  cashFlowStreak: { months: 2 },
  /** An expense at least this many times its category's median, with enough history. */
  largeExpense: { multiple: 3, minHistory: 5, windowDays: 30, historyDays: 180 },
  /** The same payee and category every month for this many months, amounts within 10%. */
  subscription: { months: 3, tolerance: 0.1 },
  /** Scheduled outflows in the next days above everyday account balances. */
  cashShortfall: { days: 14 },
  /** Changes smaller than this share of average monthly spending aren't worth a mention. */
  minShareOfSpending: 0.05,
} as const;

export type InsightTone = 'attention' | 'positive' | 'info';

/** What an insight was computed from, so it can be checked. */
export interface InsightBasis {
  from: string;
  to: string;
  /** Income and expense transactions in that period (transfers never count). */
  transactionCount: number;
}

interface Base {
  /** Stable for the same finding (rule + subject + period). */
  id: string;
  tone: InsightTone;
  basis: InsightBasis;
  /** The transactions behind it. */
  href: string;
}

export interface MonthAmount {
  month: string;
  amount: string;
}

export type InsightDto = Base &
  (
    | {
        rule: 'category_change';
        category: { id: string; name: string };
        month: string;
        amount: string;
        average: string;
        change: AmountChange;
        /** The 3 months before, oldest first. */
        history: MonthAmount[];
      }
    | {
        rule: 'spending_change' | 'income_drop';
        month: string;
        amount: string;
        average: string;
        change: AmountChange;
        history: MonthAmount[];
      }
    | {
        rule: 'cash_flow_streak';
        /** The months in a row with more spending than income, oldest first. */
        months: { month: string; income: string; expenses: string; net: string }[];
        totalNet: string;
      }
    | {
        rule: 'large_expense';
        transaction: { id: string; date: string; description: string; amount: string };
        category: { id: string; name: string };
        median: string;
        /** amount ÷ median. */
        multiple: number;
        historyCount: number;
      }
    | {
        rule: 'possible_subscription';
        description: string;
        category: { id: string; name: string };
        occurrences: { month: string; date: string; amount: string }[];
        averageAmount: string;
      }
    | {
        rule: 'cash_shortfall';
        days: number;
        /** Cash, bank and e-wallet balances, in the base currency. */
        available: string;
        outflows: string;
        shortfall: string;
        items: { date: string; label: string; amount: string }[];
      }
  );

export type InsightRule = InsightDto['rule'];

export interface InsightsDto {
  currency: CurrencyCode;
  today: string;
  /** Attention first, then info, then positive; at most 8. */
  insights: InsightDto[];
  /** How much history there is, and what the trend rules still need. */
  history: {
    completeMonths: number;
    /** Month-to-month rules need the last complete month and the 3 before it. */
    trendsReady: boolean;
  };
}
