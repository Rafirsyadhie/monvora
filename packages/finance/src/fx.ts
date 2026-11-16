import { Dec, toScale } from './decimal.js';

/** Conversion rates keep 10 decimal places (NUMERIC(20,10) in the database). */
export const RATE_SCALE = 10;

/**
 * Units of `to` per 1 unit of `from`, derived from ECB reference rates, which
 * are all quoted against the euro (1 EUR = rate units). Returns null when a
 * needed rate is missing; a rate is never guessed.
 */
export function crossRate(
  eurRates: Readonly<Record<string, string>>,
  from: string,
  to: string,
): string | null {
  if (from === to) return toScale('1', RATE_SCALE);
  const perEur = (code: string) => (code === 'EUR' ? '1' : eurRates[code]);
  const fromRate = perEur(from);
  const toRate = perEur(to);
  if (!fromRate || !toRate) return null;
  return toScale(new Dec(toRate).dividedBy(fromRate), RATE_SCALE);
}

/**
 * An amount in another currency at a stored rate, to 4 decimal places. Always
 * computed from the rounded, stored rate, so the result can be reproduced from
 * what the transaction records.
 */
export function convertAmount(amount: string, rate: string): string {
  return toScale(new Dec(amount).times(rate));
}
