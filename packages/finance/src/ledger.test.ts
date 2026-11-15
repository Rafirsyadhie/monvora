import { describe, expect, it } from 'vitest';
import { accountBalance, periodTotals, type LedgerEntry } from './ledger.js';
import { sum, toScale } from './decimal.js';

const BANK = 'bank';
const WALLET = 'wallet';
const USD = 'usd-account';

describe('accountBalance', () => {
  it('returns the opening balance when there are no transactions', () => {
    expect(accountBalance(BANK, '1000000', [])).toBe('1000000.0000');
  });

  it('adds income and subtracts expenses', () => {
    const entries: LedgerEntry[] = [
      { type: 'income', accountId: BANK, amount: '8500000' },
      { type: 'expense', accountId: BANK, amount: '125000.50' },
      { type: 'expense', accountId: WALLET, amount: '99999' }, // other account: ignored
    ];
    expect(accountBalance(BANK, '0', entries)).toBe('8374999.5000');
  });

  it('moves transfers between accounts without creating or destroying money', () => {
    const entries: LedgerEntry[] = [
      { type: 'income', accountId: BANK, amount: '5000000' },
      {
        type: 'transfer',
        accountId: BANK,
        amount: '750000',
        counterAccountId: WALLET,
        counterAmount: '750000',
      },
    ];
    const bank = accountBalance(BANK, '0', entries);
    const wallet = accountBalance(WALLET, '0', entries);
    expect(bank).toBe('4250000.0000');
    expect(wallet).toBe('750000.0000');
    expect(toScale(sum([bank, wallet]))).toBe('5000000.0000');
  });

  it('credits the received amount on cross-currency transfers', () => {
    const entries: LedgerEntry[] = [
      {
        type: 'transfer',
        accountId: BANK,
        amount: '1630000',
        counterAccountId: USD,
        counterAmount: '100.00',
      },
    ];
    expect(accountBalance(BANK, '2000000', entries)).toBe('370000.0000');
    expect(accountBalance(USD, '0', entries)).toBe('100.0000');
  });

  it('keeps liability balances negative and reduces them with payments', () => {
    const card = 'credit-card';
    const entries: LedgerEntry[] = [
      { type: 'expense', accountId: card, amount: '450000' },
      {
        type: 'transfer',
        accountId: BANK,
        amount: '300000',
        counterAccountId: card,
        counterAmount: '300000',
      },
    ];
    expect(accountBalance(card, '-1000000', entries)).toBe('-1150000.0000');
  });

  it('is exact with decimals that floats get wrong', () => {
    const entries: LedgerEntry[] = [
      { type: 'income', accountId: BANK, amount: '0.1' },
      { type: 'income', accountId: BANK, amount: '0.2' },
    ];
    expect(accountBalance(BANK, '0', entries)).toBe('0.3000');
  });

  it('refuses a transfer without a received amount', () => {
    expect(() =>
      accountBalance(WALLET, '0', [
        { type: 'transfer', accountId: BANK, amount: '10', counterAccountId: WALLET },
      ]),
    ).toThrow();
  });
});

describe('periodTotals', () => {
  it('returns zeros for an empty period', () => {
    expect(periodTotals([])).toEqual({
      income: '0.0000',
      expenses: '0.0000',
      net: '0.0000',
      unconvertedCount: 0,
    });
  });

  it('never counts transfers as income or spending', () => {
    const totals = periodTotals([
      { type: 'income', baseAmount: '8500000' },
      { type: 'expense', baseAmount: '2100000' },
      { type: 'transfer', baseAmount: '5000000' },
    ]);
    expect(totals.income).toBe('8500000.0000');
    expect(totals.expenses).toBe('2100000.0000');
    expect(totals.net).toBe('6400000.0000');
  });

  it('excludes and counts entries that have no conversion rate', () => {
    const totals = periodTotals([
      { type: 'expense', baseAmount: '100000' },
      { type: 'expense', baseAmount: null },
      { type: 'income', baseAmount: null },
    ]);
    expect(totals.expenses).toBe('100000.0000');
    expect(totals.unconvertedCount).toBe(2);
  });

  it('reports a negative net when spending exceeds income', () => {
    expect(
      periodTotals([
        { type: 'income', baseAmount: '1000000' },
        { type: 'expense', baseAmount: '1250000.75' },
      ]).net,
    ).toBe('-250000.7500');
  });
});
