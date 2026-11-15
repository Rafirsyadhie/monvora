import type { TransactionType } from '@monvora/shared';
import { Dec, toScale, type Decimal } from './decimal.js';

/**
 * The minimum a transaction needs for balance math. Amounts are always
 * positive; the transaction type decides direction.
 */
export interface LedgerEntry {
  type: TransactionType;
  accountId: string;
  amount: string;
  /** Destination account of a transfer. */
  counterAccountId?: string | null;
  /** Amount received by the destination (differs from `amount` across currencies). */
  counterAmount?: string | null;
}

/**
 * Reference implementation of the account balance rule. The API computes
 * balances in SQL; tests check that SQL against this function.
 *
 * balance = opening + income − expenses − transfers out + transfers in
 */
export function accountBalance(
  accountId: string,
  openingBalance: string,
  entries: readonly LedgerEntry[],
): string {
  let balance: Decimal = new Dec(openingBalance);
  for (const e of entries) {
    if (e.accountId === accountId) {
      if (e.type === 'income') balance = balance.plus(e.amount);
      else balance = balance.minus(e.amount); // expense, or transfer out
    }
    if (e.type === 'transfer' && e.counterAccountId === accountId) {
      if (e.counterAmount == null) {
        throw new Error('Transfer is missing its received amount');
      }
      balance = balance.plus(e.counterAmount);
    }
  }
  return toScale(balance);
}

export interface ConvertedEntry {
  type: TransactionType;
  /** Amount in the user's base currency; null when no rate was available. */
  baseAmount: string | null;
}

export interface PeriodTotals {
  income: string;
  expenses: string;
  net: string;
  /** Income/expense entries left out because they could not be converted. */
  unconvertedCount: number;
}

/**
 * Income and expense totals in the base currency.
 * Transfers move money between the user's own accounts, so they are never
 * income or spending. Entries without a conversion are excluded and counted,
 * so the UI can say so instead of guessing a rate.
 */
export function periodTotals(entries: readonly ConvertedEntry[]): PeriodTotals {
  let income: Decimal = new Dec(0);
  let expenses: Decimal = new Dec(0);
  let unconvertedCount = 0;
  for (const e of entries) {
    if (e.type === 'transfer') continue;
    if (e.baseAmount == null) {
      unconvertedCount += 1;
      continue;
    }
    if (e.type === 'income') income = income.plus(e.baseAmount);
    else expenses = expenses.plus(e.baseAmount);
  }
  return {
    income: toScale(income),
    expenses: toScale(expenses),
    net: toScale(income.minus(expenses)),
    unconvertedCount,
  };
}
