import { z } from 'zod';
import type { CurrencyCode } from './currency.js';
import { isoDateSchema } from './date-schema.js';
import { ACCOUNT_KINDS, type AccountClass, type AccountKind } from './enums.js';
import { currencyCode, signedAmount } from './money.js';

export const ACCOUNT_KIND_LABELS: Record<AccountKind, string> = {
  cash: 'Cash',
  bank: 'Bank account',
  savings: 'Savings account',
  e_wallet: 'E-wallet',
  investment: 'Investment',
  credit_card: 'Credit card',
  paylater: 'Paylater',
  loan: 'Loan',
  other_asset: 'Other asset',
  other_liability: 'Other liability',
};

export const accountNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter a name.')
  .max(60, 'Use 60 characters or fewer.');

const institutionSchema = z.string().trim().max(80, 'Use 80 characters or fewer.').nullable();

/**
 * Opening balance is signed from the user's point of view: money owed on a
 * credit card or loan is negative. The UI asks "amount owed" and negates it.
 */
export const createAccountSchema = z
  .object({
    name: accountNameSchema,
    kind: z.enum(ACCOUNT_KINDS),
    /** Defaults to the user's base currency. Can't change once the account exists. */
    currency: currencyCode.optional(),
    openingBalance: signedAmount.default('0'),
    openingDate: isoDateSchema.optional(),
    institution: institutionSchema.optional(),
    includeInNetWorth: z.boolean().optional(),
  })
  .strict();
export type CreateAccountInput = z.infer<typeof createAccountSchema>;

export const updateAccountSchema = z
  .object({
    version: z.number().int().positive(),
    name: accountNameSchema.optional(),
    kind: z.enum(ACCOUNT_KINDS).optional(),
    openingBalance: signedAmount.optional(),
    openingDate: isoDateSchema.optional(),
    institution: institutionSchema.optional(),
    includeInNetWorth: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(10_000).optional(),
  })
  .strict();
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;

export interface AccountDto {
  id: string;
  name: string;
  kind: AccountKind;
  class: AccountClass;
  currency: CurrencyCode;
  openingBalance: string;
  openingDate: string;
  /** Opening balance plus every transaction, in the account's currency. */
  balance: string;
  /**
   * The balance in the user's base currency at the latest ECB rate; equal to
   * `balance` for base-currency accounts, null when no rate is available.
   */
  baseBalance: string | null;
  /** The rate behind `baseBalance` (null for base-currency accounts or no rate). */
  rate: { rate: string; effectiveDate: string } | null;
  institution: string | null;
  includeInNetWorth: boolean;
  sortOrder: number;
  archivedAt: string | null;
  transactionCount: number;
  version: number;
}

export interface AccountsSummary {
  currency: CurrencyCode;
  /** Sum of asset accounts (active, included in net worth). */
  assets: string;
  /** Sum of liability accounts, as a negative number. */
  liabilities: string;
  /** assets + liabilities. */
  net: string;
  /** Accounts left out of the totals because no exchange rate was available. */
  unconvertedCount: number;
  /** ECB publication date of the rates used to convert other currencies (null if none). */
  rateDate: string | null;
}
