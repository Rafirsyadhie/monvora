/** One ECB publication: 1 EUR = rates[quote] units, published on `date`. */
export interface EcbRates {
  date: string;
  rates: Record<string, string>;
}

/**
 * Source of ECB reference rates for a calendar day. For a day without a
 * publication (weekend, holiday, before 16:00 CET) it returns the latest
 * earlier one, with that publication's date.
 */
export interface RateProvider {
  ecbRates(day: string, quotes: readonly string[]): Promise<EcbRates>;
}

/** The rate source couldn't be reached or answered with something unusable. */
export class RateUnavailableError extends Error {
  override name = 'RateUnavailableError';
}

const DECIMAL = /^\d{1,10}(\.\d{1,10})?$/;

/** Checks a provider answer before anything is stored. */
export function validateEcbRates(
  day: string,
  quotes: readonly string[],
  answer: EcbRates,
): EcbRates {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(answer.date) || answer.date > day) {
    throw new RateUnavailableError(`Unexpected rate date ${answer.date} for ${day}`);
  }
  const rates: Record<string, string> = {};
  for (const [quote, rate] of Object.entries(answer.rates)) {
    if (!quotes.includes(quote)) continue;
    if (!DECIMAL.test(rate) || /^0+(\.0+)?$/.test(rate)) {
      throw new RateUnavailableError(`Unusable rate for ${quote}: ${rate}`);
    }
    rates[quote] = rate;
  }
  if (Object.keys(rates).length === 0) throw new RateUnavailableError(`No rates for ${day}`);
  return { date: answer.date, rates };
}
