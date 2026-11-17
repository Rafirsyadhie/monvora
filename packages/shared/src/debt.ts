import { z } from 'zod';
import type { AccountKind } from './enums.js';
import type { CurrencyCode } from './currency.js';
import { isoDateSchema } from './date-schema.js';
import { decimalString, positiveAmount } from './money.js';

/** Annual interest rate in percent (e.g. "21" or "2.95"), up to 4 decimals. */
const interestRate = decimalString
  .refine((v) => !v.startsWith('-'), 'Use 0 or more.')
  .refine((v) => Number(v) <= 999, 'Use a rate below 1000%.')
  .refine((v) => (v.split('.')[1]?.length ?? 0) <= 4, 'Use up to 4 decimals.');

/** The terms of a card, paylater or loan. Every field is optional; add what you know. */
export const debtTermsSchema = z
  .object({
    lender: z.string().trim().max(80, 'Use 80 characters or fewer.').nullable().optional(),
    interestRate: interestRate.nullable().optional(),
    minimumPayment: positiveAmount.nullable().optional(),
    dueDay: z
      .number()
      .int()
      .min(1, 'Use a day from 1 to 31.')
      .max(31, 'Use a day from 1 to 31.')
      .nullable()
      .optional(),
    /** What was borrowed (or the limit used) at the start, for progress. */
    originalAmount: positiveAmount.nullable().optional(),
    startDate: isoDateSchema.nullable().optional(),
    notes: z.string().trim().max(1000, 'Use 1000 characters or fewer.').nullable().optional(),
    /** Required when updating existing terms. */
    version: z.number().int().positive().optional(),
  })
  .strict();
export type DebtTermsInput = z.infer<typeof debtTermsSchema>;

/**
 * A payment from one of your accounts to a debt. The whole amount moves as a
 * transfer (not spending); the interest and fee parts are recorded as
 * expenses on the debt, so the debt falls by the principal only.
 */
export const debtPaymentSchema = z
  .object({
    fromAccountId: z.uuid(),
    total: positiveAmount,
    interest: positiveAmount.optional(),
    fees: positiveAmount.optional(),
    paidOn: isoDateSchema,
    note: z.string().trim().max(140, 'Use 140 characters or fewer.').optional(),
  })
  .strict();
export type DebtPaymentInput = z.infer<typeof debtPaymentSchema>;

/** `?payment=` on a debt: try a different monthly payment. */
export const debtQuerySchema = z.object({ payment: positiveAmount.optional() });

export interface DebtTermsDto {
  lender: string | null;
  interestRate: string | null;
  minimumPayment: string | null;
  dueDay: number | null;
  originalAmount: string | null;
  startDate: string | null;
  notes: string | null;
  version: number;
}

export type PayoffDto =
  | {
      months: number;
      payoffDate: string;
      totalInterest: string;
      totalPaid: string;
      payment: string;
    }
  | {
      months: null;
      reason: 'payment_too_low' | 'too_long' | 'no_rate';
      payment: string;
      firstMonthInterest: string | null;
    };

export interface DebtSummaryDto {
  accountId: string;
  name: string;
  kind: AccountKind;
  currency: CurrencyCode;
  institution: string | null;
  /** Owed now, as a positive amount (0 when repaid; negative means the account is in credit). */
  outstanding: string;
  /** `outstanding` in the base currency at today's rate; null if no rate. */
  baseOutstanding: string | null;
  terms: DebtTermsDto | null;
  /** original − outstanding, when the original amount is known. */
  repaid: string | null;
  /** repaid ÷ original, 0–1, for the progress bar. */
  progress: number | null;
  nextDueDate: string | null;
  /** At the minimum payment (if minimum and rate are known). */
  payoff: PayoffDto | null;
}

export interface DebtPaymentDto {
  /** The transfer into the debt account. */
  transactionId: string;
  /** Set when recorded through "Record payment" (with its interest and fee split). */
  paymentId: string | null;
  paidOn: string;
  fromAccount: { id: string; name: string };
  total: string;
  interest: string;
  fees: string;
  /** total − interest − fees: what reduced the debt. */
  principal: string;
  description: string;
}

export interface DebtList {
  debts: DebtSummaryDto[];
  /** Sum of outstanding (base currency) over debts that could be converted. */
  totalOutstanding: string;
  /** Sum of minimum payments due in the base currency, where known. */
  totalMinimum: string;
  currency: CurrencyCode;
}

export interface DebtDetail extends DebtSummaryDto {
  /** Payoff at `?payment=` when given, otherwise at the minimum. */
  whatIf: PayoffDto | null;
  payments: DebtPaymentDto[];
  totals: { paid: string; interest: string; fees: string };
}
