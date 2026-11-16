import { describe, expect, it } from 'vitest';
import { createFrankfurterProvider } from '../src/modules/exchange-rates/frankfurter.js';
import {
  RateUnavailableError,
  validateEcbRates,
} from '../src/modules/exchange-rates/rate-provider.js';

const respond = (status: number, body: string) =>
  (async () => new Response(body, { status })) as unknown as typeof fetch;

describe('Frankfurter provider', () => {
  it('asks for ECB-only rates and keeps each rate’s exact decimal text', async () => {
    let asked = '';
    const provider = createFrankfurterProvider({
      fetchImpl: (async (url: URL) => {
        asked = String(url);
        return new Response(
          '[{"date":"2026-11-13","base":"EUR","quote":"GBP","rate":0.83559},' +
            '{"date":"2026-11-13","base":"EUR","quote":"IDR","rate":20163.71}]',
        );
      }) as unknown as typeof fetch,
    });
    const rates = await provider.ecbRates('2026-11-14', ['GBP', 'IDR']);
    expect(rates).toEqual({ date: '2026-11-13', rates: { GBP: '0.83559', IDR: '20163.71' } });
    const url = new URL(asked);
    expect(url.pathname).toBe('/v2/rates');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      base: 'EUR',
      quotes: 'GBP,IDR',
      providers: 'ECB',
      date: '2026-11-14',
    });
  });

  it('turns every failure into RateUnavailableError', async () => {
    const cases: (typeof fetch)[] = [
      respond(500, 'oops'),
      respond(404, '{"message":"not found"}'),
      respond(200, 'not json'),
      respond(200, '[]'),
      respond(
        200,
        '[{"date":"2026-11-13","base":"EUR","quote":"USD","rate":1.1},{"date":"2026-11-12","base":"EUR","quote":"IDR","rate":20000}]',
      ),
      (async () => {
        throw new TypeError('fetch failed');
      }) as unknown as typeof fetch,
    ];
    for (const fetchImpl of cases) {
      const provider = createFrankfurterProvider({ fetchImpl });
      await expect(provider.ecbRates('2026-11-14', ['USD', 'IDR'])).rejects.toBeInstanceOf(
        RateUnavailableError,
      );
    }
  });
});

describe('validateEcbRates', () => {
  it('refuses answers from after the day asked, odd numbers, and empty sets', () => {
    expect(() =>
      validateEcbRates('2026-11-14', ['USD'], { date: '2026-11-15', rates: { USD: '1.1' } }),
    ).toThrow(RateUnavailableError);
    for (const rate of ['0', '-1.1', '1e-5', 'abc', '1.12345678901']) {
      expect(() =>
        validateEcbRates('2026-11-14', ['USD'], { date: '2026-11-13', rates: { USD: rate } }),
      ).toThrow(RateUnavailableError);
    }
    expect(() =>
      validateEcbRates('2026-11-14', ['USD'], { date: '2026-11-13', rates: { XYZ: '1' } }),
    ).toThrow(RateUnavailableError);
  });

  it('keeps only the currencies asked for', () => {
    expect(
      validateEcbRates('2026-11-14', ['USD'], {
        date: '2026-11-13',
        rates: { USD: '1.1052', TRY: '38.1' },
      }),
    ).toEqual({ date: '2026-11-13', rates: { USD: '1.1052' } });
  });
});
