import { z } from 'zod';
import { CURRENCIES, CURRENCY_CODES, type CurrencyCode } from './currency.js';

/**
 * Money travels as decimal strings, never as JS numbers.
 * Shape matches the database column NUMERIC(19,4): up to 15 integer digits
 * and up to 4 fractional digits.
 */
const DECIMAL_PATTERN = /^-?(0|[1-9]\d{0,14})(\.\d{1,4})?$/;
const ZERO_PATTERN = /^-?0(\.0+)?$/;

export const decimalString = z
  .string()
  .trim()
  .regex(DECIMAL_PATTERN, 'Enter a number with up to 4 decimal places')
  .refine(
    (v) => !(v.startsWith('-') && ZERO_PATTERN.test(v)),
    'Negative zero is not a valid amount',
  );

/** A strictly positive amount, e.g. a transaction amount. */
export const positiveAmount = decimalString.refine(
  (v) => !v.startsWith('-') && !ZERO_PATTERN.test(v),
  'Amount must be greater than zero',
);

/** A signed amount, e.g. an opening balance (negative for money owed). */
export const signedAmount = decimalString;

/** Zero or more, e.g. an estimated value (a written-off car can be worth 0). */
export const nonNegativeAmount = decimalString.refine((v) => !v.startsWith('-'), 'Use 0 or more');

export const currencyCode = z.enum(CURRENCY_CODES);

/** True when the amount has no more decimals than the currency allows (e.g. none for JPY). */
export function fitsCurrencyPrecision(amount: string, currency: CurrencyCode): boolean {
  const fraction = amount.split('.')[1] ?? '';
  const significant = fraction.replace(/0+$/, '');
  return significant.length <= CURRENCIES[currency].minorUnits;
}

export interface Money {
  amount: string;
  currency: CurrencyCode;
}
