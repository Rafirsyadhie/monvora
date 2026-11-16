import { z } from 'zod';
import type { CurrencyCode } from './currency.js';
import { isoDateSchema } from './dates.js';
import { currencyCode } from './money.js';

/** Where every non-identity rate comes from. Shown next to converted amounts. */
export const RATE_SOURCE_LABEL = 'ECB reference rate';

export const exchangeRateQuerySchema = z
  .object({
    from: currencyCode,
    to: currencyCode,
    /** The day the rate is for (default today). Weekends and holidays use the last ECB rate. */
    date: isoDateSchema.optional(),
  })
  .strict();
export type ExchangeRateQuery = z.infer<typeof exchangeRateQuerySchema>;

export interface ExchangeRateQuote {
  from: CurrencyCode;
  to: CurrencyCode;
  /** Units of `to` per 1 unit of `from`, 10 decimal places. */
  rate: string;
  /** The day asked for. */
  requestedDate: string;
  /** The ECB publication the rate comes from (may be earlier: weekends, holidays). */
  effectiveDate: string;
  source: 'identity' | 'ecb';
}
