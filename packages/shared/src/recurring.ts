import { z } from 'zod';
import type { CurrencyCode } from './currency.js';
import { isoDateSchema } from './date-schema.js';
import {
  RECURRENCE_FREQUENCIES,
  type OccurrenceStatus,
  type RecurrenceFrequency,
  type RecurringStatus,
  type TransactionType,
} from './enums.js';
import { positiveAmount } from './money.js';
import type { TransactionAccountRef } from './transaction.js';

export const FREQUENCY_LABELS: Record<RecurrenceFrequency, { one: string; many: string }> = {
  daily: { one: 'day', many: 'days' },
  weekly: { one: 'week', many: 'weeks' },
  monthly: { one: 'month', many: 'months' },
  yearly: { one: 'year', many: 'years' },
};

const schedule = {
  frequency: z.enum(RECURRENCE_FREQUENCIES),
  interval: z.number().int().min(1, 'Use 1 or more.').max(99, 'Use 99 or fewer.').default(1),
  startDate: isoDateSchema,
  endDate: isoDateSchema.nullable().optional(),
  /** Hold each occurrence for confirmation instead of posting it automatically. */
  confirmFirst: z.boolean().default(false),
};

const template = {
  amount: positiveAmount,
  description: z.string().trim().max(140, 'Use 140 characters or fewer.').optional(),
  notes: z.string().trim().max(1000, 'Use 1000 characters or fewer.').nullable().optional(),
};

const incomeOrExpense = (type: 'income' | 'expense') =>
  z
    .object({
      type: z.literal(type),
      accountId: z.uuid(),
      categoryId: z.uuid(),
      ...template,
      ...schedule,
    })
    .strict();
const transfer = z
  .object({
    type: z.literal('transfer'),
    accountId: z.uuid(),
    counterAccountId: z.uuid(),
    counterAmount: positiveAmount.optional(),
    ...template,
    ...schedule,
  })
  .strict();

function checks(
  v: {
    type: string;
    accountId: string;
    counterAccountId?: string;
    startDate: string;
    endDate?: string | null;
  },
  ctx: z.RefinementCtx,
) {
  if (v.type === 'transfer' && v.accountId === v.counterAccountId) {
    ctx.addIssue({
      code: 'custom',
      path: ['counterAccountId'],
      message: 'Choose a different account to transfer to.',
    });
  }
  if (v.endDate && v.endDate < v.startDate) {
    ctx.addIssue({
      code: 'custom',
      path: ['endDate'],
      message: 'The end date is before the start.',
    });
  }
}

export const createRecurringSchema = z
  .discriminatedUnion('type', [incomeOrExpense('income'), incomeOrExpense('expense'), transfer])
  .superRefine(checks);
export type CreateRecurringInput = z.infer<typeof createRecurringSchema>;

const version = { version: z.number().int().positive() };
/** Full replacement of a rule's template and schedule. Dates already handled are never posted again. */
export const updateRecurringSchema = z
  .discriminatedUnion('type', [
    incomeOrExpense('income').extend(version),
    incomeOrExpense('expense').extend(version),
    transfer.extend(version),
  ])
  .superRefine(checks);
export type UpdateRecurringInput = z.infer<typeof updateRecurringSchema>;

/** Confirming a held occurrence; bills that vary can be posted with the real amount. */
export const confirmOccurrenceSchema = z
  .object({ amount: positiveAmount.optional(), counterAmount: positiveAmount.optional() })
  .strict();
export type ConfirmOccurrenceInput = z.infer<typeof confirmOccurrenceSchema>;

export interface RecurringRuleDto {
  id: string;
  type: TransactionType;
  account: TransactionAccountRef;
  counterAccount: TransactionAccountRef | null;
  category: { id: string; name: string; parentName: string | null; archived: boolean } | null;
  amount: string;
  currency: CurrencyCode;
  counterAmount: string | null;
  description: string;
  notes: string | null;
  frequency: RecurrenceFrequency;
  interval: number;
  startDate: string;
  endDate: string | null;
  confirmFirst: boolean;
  status: RecurringStatus;
  /** The next date to be processed; null once ended. */
  nextDate: string | null;
  pendingCount: number;
  failedCount: number;
  version: number;
  createdAt: string;
}

export interface OccurrenceDto {
  id: string;
  ruleId: string;
  /** The rule's description (or category / "Transfer"), for lists across rules. */
  label: string;
  type: TransactionType;
  date: string;
  status: OccurrenceStatus;
  /** The transaction it created; null if not posted, or deleted later. */
  transactionId: string | null;
  /** Why it failed, in plain words. */
  reason: string | null;
  amount: string;
  currency: CurrencyCode;
}

export interface RecurringList {
  rules: RecurringRuleDto[];
  /** Occurrences waiting for confirmation, oldest first. */
  pending: OccurrenceDto[];
  /** Occurrences that couldn't be posted, newest first. */
  failed: OccurrenceDto[];
}

export interface RecurringDetail extends RecurringRuleDto {
  /** Latest 50 occurrences, newest first. */
  occurrences: OccurrenceDto[];
  /** The next five dates, if the rule is active. */
  upcoming: string[];
}

/** What a run did: transactions posted, occurrences held for confirmation, and failures. */
export interface RecurringRunResult {
  posted: number;
  pending: number;
  failed: number;
}

/** "Every month", "Every 2 weeks". */
export function describeSchedule(frequency: RecurrenceFrequency, interval: number): string {
  const unit = FREQUENCY_LABELS[frequency];
  return interval === 1 ? `Every ${unit.one}` : `Every ${interval} ${unit.many}`;
}
