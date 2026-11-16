import { addDays, dayOfWeek } from '@monvora/shared';
import {
  RateUnavailableError,
  type RateProvider,
} from '../src/modules/exchange-rates/rate-provider.js';

/**
 * A stand-in for Frankfurter with round numbers, so expected conversions are
 * easy to check by hand: 1 USD = 16,000 IDR, 1 SGD = 12,500 IDR, 1 JPY = 125 IDR.
 * Like the ECB, it publishes on weekdays only (plus any listed holidays), and a
 * request for another day answers with the latest earlier publication.
 */
export const FAKE_EUR_RATES: Record<string, string> = {
  IDR: '20000',
  USD: '1.25',
  SGD: '1.6',
  JPY: '160',
  GBP: '0.8',
  MYR: '5',
  THB: '40',
  PHP: '62.5',
  KRW: '1600',
  CNY: '8',
  HKD: '10',
  INR: '100',
  AUD: '2',
  NZD: '2.5',
  CHF: '1',
  CAD: '1.6',
};

export interface FakeRateProvider extends RateProvider {
  /** Days the provider was asked about, in order. */
  calls: string[];
  /** While true, every request fails as if Frankfurter were down. */
  failing: boolean;
  holidays: Set<string>;
  /** Replace some rates from a publication date on (e.g. to show a rate moving). */
  setRates(fromDate: string, rates: Record<string, string>): void;
}

export function createFakeRateProvider(): FakeRateProvider {
  const changes: { from: string; rates: Record<string, string> }[] = [];
  const provider: FakeRateProvider = {
    calls: [],
    failing: false,
    holidays: new Set(),
    setRates(from, rates) {
      changes.push({ from, rates });
      changes.sort((a, b) => (a.from < b.from ? -1 : 1));
    },
    async ecbRates(day, quotes) {
      provider.calls.push(day);
      if (provider.failing) throw new RateUnavailableError('fake provider is down');
      let date = day;
      while ([0, 6].includes(dayOfWeek(date)) || provider.holidays.has(date)) {
        date = addDays(date, -1);
      }
      const rates = { ...FAKE_EUR_RATES };
      for (const change of changes) if (change.from <= date) Object.assign(rates, change.rates);
      return {
        date,
        rates: Object.fromEntries(quotes.filter((q) => rates[q]).map((q) => [q, rates[q]!])),
      };
    },
  };
  return provider;
}
