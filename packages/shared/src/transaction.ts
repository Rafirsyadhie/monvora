import { z } from 'zod';
import type { CurrencyCode } from './currency.js';
import { isoDateSchema } from './date-schema.js';
import {
  TRANSACTION_TYPES,
  type AccountKind,
  type FxSource,
  type TransactionType,
} from './enums.js';
import { positiveAmount } from './money.js';

const common = {
  amount: positiveAmount,
  occurredOn: isoDateSchema,
  description: z.string().trim().max(140, 'Use 140 characters or fewer.').optional(),
  notes: z.string().trim().max(1000, 'Use 1000 characters or fewer.').nullable().optional(),
};

const incomeOrExpense = (type: 'income' | 'expense') =>
  z
    .object({ type: z.literal(type), accountId: z.uuid(), categoryId: z.uuid(), ...common })
    .strict();

const transfer = z
  .object({
    type: z.literal('transfer'),
    accountId: z.uuid(),
    counterAccountId: z.uuid(),
    /** What arrived, in the destination account's currency. Required across currencies. */
    counterAmount: positiveAmount.optional(),
    ...common,
  })
  .strict();

function sameAccountCheck(
  value: { type: string; accountId: string; counterAccountId?: string },
  ctx: z.RefinementCtx,
) {
  if (value.type === 'transfer' && value.accountId === value.counterAccountId) {
    ctx.addIssue({
      code: 'custom',
      path: ['counterAccountId'],
      message: 'Choose a different account to transfer to.',
    });
  }
}

export const createTransactionSchema = z
  .discriminatedUnion('type', [incomeOrExpense('income'), incomeOrExpense('expense'), transfer])
  .superRefine(sameAccountCheck);
export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;

const version = { version: z.number().int().positive() };
/** Full replacement of a transaction; `version` must match the stored one. */
export const updateTransactionSchema = z
  .discriminatedUnion('type', [
    incomeOrExpense('income').extend(version),
    incomeOrExpense('expense').extend(version),
    transfer.extend(version),
  ])
  .superRefine(sameAccountCheck);
export type UpdateTransactionInput = z.infer<typeof updateTransactionSchema>;

export const TRANSACTION_SORTS = ['date_desc', 'date_asc', 'amount_desc', 'amount_asc'] as const;
export type TransactionSort = (typeof TRANSACTION_SORTS)[number];

export const listTransactionsQuerySchema = z
  .object({
    cursor: z.string().max(500).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
    type: z.enum(TRANSACTION_TYPES).optional(),
    accountId: z.uuid().optional(),
    categoryId: z.uuid().optional(),
    /** Expenses counted by a budget (its categories and their subcategories). */
    budgetId: z.uuid().optional(),
    q: z.string().trim().max(100).optional(),
    sort: z.enum(TRANSACTION_SORTS).default('date_desc'),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, {
    path: ['to'],
    message: 'The end date is before the start.',
  });
export type ListTransactionsQuery = z.infer<typeof listTransactionsQuerySchema>;

export interface TransactionAccountRef {
  id: string;
  name: string;
  kind: AccountKind;
  currency: CurrencyCode;
}

export interface TransactionDto {
  id: string;
  type: TransactionType;
  occurredOn: string;
  description: string;
  notes: string | null;
  /** Always positive; `type` gives the direction. */
  amount: string;
  currency: CurrencyCode;
  account: TransactionAccountRef;
  counterAccount: TransactionAccountRef | null;
  counterAmount: string | null;
  counterCurrency: CurrencyCode | null;
  category: { id: string; name: string; parentName: string | null; archived: boolean } | null;
  baseCurrency: CurrencyCode;
  /** Amount in the base currency; null when no rate was available. */
  baseAmount: string | null;
  /** The rate used when the transaction was recorded (kept, never recalculated). */
  fxRate: string | null;
  /** ECB publication date of that rate. */
  fxRateDate: string | null;
  fxSource: FxSource | null;
  version: number;
  createdAt: string;
}

export interface TransactionTotals {
  currency: CurrencyCode;
  income: string;
  expenses: string;
  net: string;
  count: number;
  transferCount: number;
  /** Income/expense transactions left out because they have no conversion. */
  unconvertedCount: number;
}

export interface TransactionList {
  transactions: TransactionDto[];
  nextCursor: string | null;
  totals: TransactionTotals;
  /** Net (income − expenses) for each date on this page, over all matching transactions that day. Days with only transfers have no entry. */
  dayNets: Record<string, string>;
}
