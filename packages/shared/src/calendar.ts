import { z } from 'zod';
import { isoMonthSchema } from './analytics.js';
import type { CurrencyCode } from './currency.js';
import type { TransactionType } from './enums.js';

export const calendarQuerySchema = z.object({ month: isoMonthSchema.optional() }).strict();
export type CalendarQuery = z.infer<typeof calendarQuerySchema>;

/**
 * What a calendar entry is: a recorded transaction, a recurring date (still to
 * come, waiting for confirmation, or failed), a debt payment due date, or a
 * savings goal's target date.
 */
export type CalendarEventKind = 'transaction' | 'recurring' | 'debt_due' | 'goal_deadline';
export type CalendarEventStatus =
  'recorded' | 'scheduled' | 'pending' | 'failed' | 'due' | 'deadline';

export const CALENDAR_KIND_LABELS: Record<CalendarEventKind, string> = {
  transaction: 'Transaction',
  recurring: 'Recurring',
  debt_due: 'Debt due',
  goal_deadline: 'Goal deadline',
};

export interface CalendarEvent {
  /** Unique within the response. */
  id: string;
  kind: CalendarEventKind;
  status: CalendarEventStatus;
  date: string;
  title: string;
  /** Secondary line: the account, "Waiting for confirmation", "Minimum payment"… */
  detail: string | null;
  /** For transactions and recurring dates. */
  type: TransactionType | null;
  /** In `currency`; null when unknown (e.g. a debt without a minimum payment). */
  amount: string | null;
  currency: CurrencyCode;
  /** Where to see or act on it. */
  href: string;
}

export interface CalendarDay {
  date: string;
  /** Recorded income and spending that day, in the base currency (transfers excluded). */
  income: string;
  expenses: string;
  events: CalendarEvent[];
}

export interface CalendarDto {
  month: string;
  from: string;
  to: string;
  today: string;
  currency: CurrencyCode;
  /** 0 = Sunday … 6 = Saturday (the user's preference). */
  weekStartsOn: number;
  /** Every day of the month, in order. */
  days: CalendarDay[];
  totals: { income: string; expenses: string; net: string; transactionCount: number };
  /** Scheduled, due and deadline events in the next 30 days, soonest first (at most 15). */
  upcoming: CalendarEvent[];
}
