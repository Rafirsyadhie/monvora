import { and, eq } from 'drizzle-orm';
import { convertAmount, crossRate } from '@monvora/finance';
import { CURRENCY_CODES, type CurrencyCode, type ExchangeRateQuote } from '@monvora/shared';
import type { AppDatabase } from '../../db/client.js';
import { exchangeRateDays, exchangeRates } from '../../db/schema/index.js';
import { validateEcbRates, type RateProvider } from './rate-provider.js';

/** Every supported currency except the euro, which ECB rates are quoted against. */
const QUOTES = CURRENCY_CODES.filter((c) => c !== 'EUR');

/** How long today's answer is trusted before asking again (the ECB publishes once a day). */
const TODAY_TTL_MS = 60 * 60 * 1000;

export interface DayRates {
  /** The calendar day asked for (never after today). */
  day: string;
  /** The ECB publication that applies to it. */
  effectiveDate: string;
  /** 1 EUR = rates[quote]. */
  rates: Record<string, string>;
}

export interface RateService {
  /** ECB rates that apply to a calendar day, or null if none can be obtained. */
  ratesFor(day: string): Promise<DayRates | null>;
  /** A conversion rate for one pair on one day, or null if unavailable. */
  quote(from: CurrencyCode, to: CurrencyCode, day: string): Promise<ExchangeRateQuote | null>;
}

/**
 * Rates are fetched on demand and cached in the database: a past day is
 * fetched at most once, ever; today is refreshed at most hourly. Uses the
 * server's own connection (not a user's), because only the server may write
 * reference rates. Failures return null, never a guess.
 */
export function createRateService(
  db: AppDatabase,
  provider: RateProvider,
  { now = () => new Date(), log = (_message: string) => {} } = {},
): RateService {
  async function storedRates(effectiveDate: string) {
    const rows = await db
      .select({ quote: exchangeRates.quoteCurrency, rate: exchangeRates.rate })
      .from(exchangeRates)
      .where(
        and(
          eq(exchangeRates.source, 'ecb'),
          eq(exchangeRates.baseCurrency, 'EUR'),
          eq(exchangeRates.rateDate, effectiveDate),
        ),
      );
    return Object.fromEntries(rows.map((r) => [r.quote, r.rate]));
  }

  async function ratesFor(requested: string): Promise<DayRates | null> {
    const current = now();
    const today = current.toISOString().slice(0, 10);
    const day = requested > today ? today : requested;

    const [cached] = await db.select().from(exchangeRateDays).where(eq(exchangeRateDays.day, day));
    const fresh =
      cached && (cached.final || current.getTime() - cached.fetchedAt.getTime() < TODAY_TTL_MS);
    if (cached && fresh) {
      return {
        day,
        effectiveDate: cached.effectiveDate,
        rates: await storedRates(cached.effectiveDate),
      };
    }

    try {
      const answer = validateEcbRates(day, QUOTES, await provider.ecbRates(day, QUOTES));
      await db
        .insert(exchangeRates)
        .values(
          Object.entries(answer.rates).map(([quote, rate]) => ({
            baseCurrency: 'EUR',
            quoteCurrency: quote,
            rate,
            rateDate: answer.date,
            source: 'ecb' as const,
          })),
        )
        .onConflictDoNothing();
      const final = day < today; // A past day can't get a newer publication.
      await db
        .insert(exchangeRateDays)
        .values({ day, effectiveDate: answer.date, final, fetchedAt: current })
        .onConflictDoUpdate({
          target: exchangeRateDays.day,
          set: { effectiveDate: answer.date, final, fetchedAt: current },
        });
      return { day, effectiveDate: answer.date, rates: await storedRates(answer.date) };
    } catch (error) {
      log(`Exchange rates for ${day} unavailable: ${(error as Error).message}`);
      // Today's earlier answer is still the latest known publication; keep using it.
      if (cached) {
        return {
          day,
          effectiveDate: cached.effectiveDate,
          rates: await storedRates(cached.effectiveDate),
        };
      }
      return null;
    }
  }

  async function quote(
    from: CurrencyCode,
    to: CurrencyCode,
    day: string,
  ): Promise<ExchangeRateQuote | null> {
    if (from === to) {
      return {
        from,
        to,
        rate: '1.0000000000',
        requestedDate: day,
        effectiveDate: day,
        source: 'identity',
      };
    }
    const found = await ratesFor(day);
    if (!found) return null;
    const rate = crossRate(found.rates, from, to);
    if (!rate) return null;
    return {
      from,
      to,
      rate,
      requestedDate: day,
      effectiveDate: found.effectiveDate,
      source: 'ecb',
    };
  }

  return { ratesFor, quote };
}

/** Converts an amount with a quote's rate (4 decimal places). */
export const convertWith = (amount: string, quote: ExchangeRateQuote) =>
  convertAmount(amount, quote.rate);
