import { describe, expect, it } from 'vitest';
import {
  balanceOn,
  netWorthSeries,
  valueOn,
  type DailyChange,
  type SeriesAccount,
} from './networth.js';

const bank: SeriesAccount = {
  id: 'bank',
  class: 'asset',
  currency: 'IDR',
  openingBalance: '1000000',
  openingDate: '2026-09-01',
};
const card: SeriesAccount = {
  id: 'card',
  class: 'liability',
  currency: 'IDR',
  openingBalance: '-500000',
  openingDate: '2026-10-15',
};
const wise: SeriesAccount = {
  id: 'wise',
  class: 'asset',
  currency: 'USD',
  openingBalance: '100',
  openingDate: '2026-09-01',
};
const changes: DailyChange[] = [
  { accountId: 'bank', date: '2026-09-25', change: '8000000' },
  { accountId: 'bank', date: '2026-10-05', change: '-3000000' },
  { accountId: 'card', date: '2026-10-20', change: '-250000' },
  { accountId: 'bank', date: '2026-11-02', change: '-750000' },
  { accountId: 'card', date: '2026-11-02', change: '750000' },
];

describe('net worth', () => {
  it('reads account balances as of a date, counting the opening from its date', () => {
    expect(balanceOn(bank, changes, '2026-08-31').toString()).toBe('0');
    expect(balanceOn(bank, changes, '2026-09-30').toString()).toBe('9000000');
    expect(balanceOn(card, changes, '2026-10-31').toString()).toBe('-750000');
    expect(balanceOn(card, changes, '2026-11-30').toString()).toBe('0');
  });

  it('uses the latest valuation on or before a date', () => {
    const house = {
      id: 'house',
      currency: 'IDR',
      valuations: [
        { valuedOn: '2026-10-01', value: '900000000' },
        { valuedOn: '2026-06-01', value: '850000000' },
      ],
    };
    expect(valueOn(house, '2026-05-31')).toBeNull();
    expect(valueOn(house, '2026-09-30')).toBe('850000000');
    expect(valueOn(house, '2026-10-31')).toBe('900000000');
  });

  it('adds converted balances and estimated assets for each date', () => {
    const series = netWorthSeries({
      dates: ['2026-09-30', '2026-10-31', '2026-11-30'],
      accounts: [bank, card, wise],
      changes,
      assets: [
        {
          id: 'car',
          currency: 'IDR',
          valuations: [{ valuedOn: '2026-10-10', value: '150000000' }],
        },
      ],
      rateFor: (currency, date) =>
        currency === 'IDR' ? '1' : date === '2026-10-31' ? null : '16000.0000000000',
    });
    expect(series).toEqual([
      {
        date: '2026-09-30',
        assets: '10600000.0000',
        liabilities: '0.0000',
        net: '10600000.0000',
        missingRates: 0,
      },
      // October: no USD rate, so Wise is left out and counted.
      {
        date: '2026-10-31',
        assets: '156000000.0000',
        liabilities: '-750000.0000',
        net: '155250000.0000',
        missingRates: 1,
      },
      {
        date: '2026-11-30',
        assets: '156850000.0000',
        liabilities: '0.0000',
        net: '156850000.0000',
        missingRates: 0,
      },
    ]);
  });

  it('counts archived accounts and sold assets only before the day they were archived', () => {
    const series = netWorthSeries({
      dates: ['2026-09-30', '2026-10-31', '2026-11-30'],
      accounts: [{ ...bank, until: '2026-11-01' }],
      changes,
      assets: [
        {
          id: 'car',
          currency: 'IDR',
          valuations: [{ valuedOn: '2026-09-01', value: '150000000' }],
          until: '2026-10-31',
        },
      ],
      rateFor: () => '1',
    });
    expect(series.map((p) => p.net)).toEqual([
      '159000000.0000', // bank 9,000,000 + car
      '6000000.0000', // the car went on the 31st; the bank still counts
      '0.0000', // the bank was archived on 1 November
    ]);
  });
});
