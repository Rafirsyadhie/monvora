import { RateUnavailableError, type RateProvider } from './rate-provider.js';

interface FrankfurterRow {
  date: string;
  base: string;
  quote: string;
  rate: string;
}

/**
 * ECB reference rates through Frankfurter's v2 API, restricted to the ECB
 * (`providers=ECB`); without it, v2 blends other sources. Only currency codes
 * and a date are sent. Rates are read as their exact decimal text, never via
 * floating point.
 */
export function createFrankfurterProvider({
  baseUrl = 'https://api.frankfurter.dev',
  timeoutMs = 5000,
  fetchImpl = fetch,
}: { baseUrl?: string; timeoutMs?: number; fetchImpl?: typeof fetch } = {}): RateProvider {
  return {
    async ecbRates(day, quotes) {
      const url = new URL('/v2/rates', baseUrl);
      url.searchParams.set('base', 'EUR');
      url.searchParams.set('quotes', quotes.join(','));
      url.searchParams.set('providers', 'ECB');
      url.searchParams.set('date', day);
      let response: Response;
      try {
        response = await fetchImpl(url, {
          headers: { accept: 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        throw new RateUnavailableError('The exchange-rate service could not be reached.', {
          cause: error,
        });
      }
      if (!response.ok) {
        throw new RateUnavailableError(`The exchange-rate service answered ${response.status}.`);
      }
      let rows: FrankfurterRow[];
      try {
        // Keep each number's source text: 0.83559 stays "0.83559".
        rows = JSON.parse(await response.text(), (_key, value, context?: { source?: string }) =>
          typeof value === 'number' ? (context?.source ?? String(value)) : value,
        );
      } catch (error) {
        throw new RateUnavailableError('The exchange-rate service sent invalid data.', {
          cause: error,
        });
      }
      if (!Array.isArray(rows) || rows.length === 0) {
        throw new RateUnavailableError(`No ECB rates available for ${day}.`);
      }
      const date = rows[0]!.date;
      if (rows.some((r) => r.base !== 'EUR' || r.date !== date)) {
        throw new RateUnavailableError('The exchange-rate service sent mixed rates.');
      }
      return { date, rates: Object.fromEntries(rows.map((r) => [r.quote, String(r.rate)])) };
    },
  };
}
