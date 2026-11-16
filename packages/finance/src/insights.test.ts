import { describe, expect, it } from 'vitest';
import {
  cashFlowStreak,
  cashShortfall,
  categoryChanges,
  incomeDrop,
  largeExpenses,
  median,
  possibleSubscriptions,
  spendingChange,
  type InsightMonth,
} from './insights.js';

const m = (month: string, income: string, expenses: string): InsightMonth => ({
  month,
  income,
  expenses,
});

describe('insight rules', () => {
  it('takes exact medians', () => {
    expect(median(['5', '1', '3'])).toBe('3.0000');
    expect(median(['10', '20', '30', '41'])).toBe('25.0000');
    expect(median([])).toBe('0.0000');
  });

  it('flags total spending moving 15% or more from the 3 months before', () => {
    const months = [
      m('2026-07', '10000000', '8000000'),
      m('2026-08', '10000000', '8000000'),
      m('2026-09', '10000000', '8000000'),
    ];
    const up = spendingChange([...months, m('2026-10', '10000000', '9600000')]);
    expect(up).toMatchObject({
      month: '2026-10',
      amount: '9600000.0000',
      average: '8000000.0000',
      change: { amount: '1600000.0000', percent: 0.2 },
    });
    expect(up!.history.map((h) => h.month)).toEqual(['2026-07', '2026-08', '2026-09']);
    expect(spendingChange([...months, m('2026-10', '10000000', '6400000')])!.change.percent).toBe(
      -0.2,
    );
    expect(spendingChange([...months, m('2026-10', '10000000', '9000000')])).toBeNull(); // +12.5%
    expect(spendingChange(months)).toBeNull(); // not enough history
  });

  it('flags income 20% below the 3 months before, only when each had income', () => {
    const base = [
      m('2026-07', '10000000', '1'),
      m('2026-08', '10000000', '1'),
      m('2026-09', '10000000', '1'),
    ];
    expect(incomeDrop([...base, m('2026-10', '7500000', '1')])).toMatchObject({
      change: { percent: -0.25 },
    });
    expect(incomeDrop([...base, m('2026-10', '8500000', '1')])).toBeNull();
    expect(
      incomeDrop([m('2026-07', '0', '1'), ...base.slice(1), m('2026-10', '1', '1')]),
    ).toBeNull();
  });

  it('flags categories that moved 25% or more, with enough history and size', () => {
    const prior = ['2026-07', '2026-08', '2026-09'];
    const found = categoryChanges(
      '2026-10',
      prior,
      [
        {
          id: 'eat',
          name: 'Eating out',
          amounts: {
            '2026-07': '1000000',
            '2026-08': '1200000',
            '2026-09': '1100000',
            '2026-10': '1650000',
          },
        },
        {
          id: 'gro',
          name: 'Groceries',
          amounts: {
            '2026-07': '2000000',
            '2026-08': '2000000',
            '2026-09': '2000000',
            '2026-10': '1400000',
          },
        },
        { id: 'new', name: 'Travel', amounts: { '2026-09': '500000', '2026-10': '5000000' } }, // only one month before
        {
          id: 'tiny',
          name: 'Fees',
          amounts: { '2026-07': '1000', '2026-08': '1000', '2026-09': '1000', '2026-10': '5000' },
        }, // too small to matter
      ],
      '8000000',
    );
    expect(found.map((f) => [f.category.name, f.change.amount, f.change.percent])).toEqual([
      ['Groceries', '-600000.0000', -0.3],
      ['Eating out', '550000.0000', 0.5],
    ]);
  });

  it('finds months in a row with more spending than income', () => {
    const streak = cashFlowStreak([
      m('2026-08', '10', '5'),
      m('2026-09', '10', '12'),
      m('2026-10', '10', '15'),
    ]);
    expect(streak).toEqual({
      months: [
        { month: '2026-09', income: '10.0000', expenses: '12.0000', net: '-2.0000' },
        { month: '2026-10', income: '10.0000', expenses: '15.0000', net: '-5.0000' },
      ],
      totalNet: '-7.0000',
    });
    expect(cashFlowStreak([m('2026-09', '10', '12'), m('2026-10', '10', '9')])).toBeNull();
    expect(cashFlowStreak([m('2026-10', '10', '12')])).toBeNull();
  });

  it('flags expenses three times their category’s median, with enough history', () => {
    const history = new Map([
      ['eat', ['100000', '120000', '90000', '110000', '100000']],
      ['short', ['100000', '100000']],
    ]);
    const rows = [
      {
        id: 'a',
        date: '2026-11-10',
        description: 'Wedding dinner',
        amount: '600000',
        categoryId: 'eat',
        categoryName: 'Eating out',
      },
      {
        id: 'b',
        date: '2026-11-11',
        description: 'Lunch',
        amount: '250000',
        categoryId: 'eat',
        categoryName: 'Eating out',
      },
      {
        id: 'c',
        date: '2026-11-12',
        description: 'Big',
        amount: '900000',
        categoryId: 'short',
        categoryName: 'Other',
      },
    ];
    const found = largeExpenses(rows, history, '8000000');
    expect(found.map((f) => [f.row.id, f.median, f.multiple, f.historyCount])).toEqual([
      ['a', '100000.0000', 6, 5],
    ]);
  });

  it('spots regular payments not set up as recurring', () => {
    const months = ['2026-08', '2026-09', '2026-10'];
    const row = (key: string, month: string, amount: string, category = 'subs') => ({
      key,
      description: key === 'spotify' ? 'Spotify' : key,
      categoryId: category,
      categoryName: 'Bills',
      month,
      date: `${month}-05`,
      amount,
    });
    const found = possibleSubscriptions(
      [
        row('spotify', '2026-08', '54990'),
        row('spotify', '2026-09', '54990'),
        row('spotify', '2026-10', '59990'),
        row('netflix', '2026-08', '186000'),
        row('netflix', '2026-09', '186000'),
        row('netflix', '2026-10', '186000'),
        row('gym', '2026-08', '300000'),
        row('gym', '2026-10', '300000'), // a month missing
        row('grab', '2026-08', '20000'),
        row('grab', '2026-09', '90000'),
        row('grab', '2026-10', '35000'), // amounts vary
        // Twice a month (rides, meals): not a subscription.
        row('gojek', '2026-08', '25000'),
        row('gojek', '2026-08', '25000'),
        row('gojek', '2026-09', '25000'),
        row('gojek', '2026-10', '25000'),
      ],
      months,
      new Set(['netflix']), // already a recurring rule
    );
    expect(found.map((f) => [f.description, f.averageAmount, f.occurrences.length])).toEqual([
      ['Spotify', '56656.6667', 3],
    ]);
  });

  it('warns when scheduled outflows exceed what’s available', () => {
    const items = [
      { date: '2026-11-25', label: 'Card minimum', amount: '500000' },
      { date: '2026-11-20', label: 'Rent', amount: '4500000' },
    ];
    expect(cashShortfall('3000000', items)).toEqual({
      available: '3000000.0000',
      outflows: '5000000.0000',
      shortfall: '2000000.0000',
      items: [
        { date: '2026-11-20', label: 'Rent', amount: '4500000.0000' },
        { date: '2026-11-25', label: 'Card minimum', amount: '500000.0000' },
      ],
    });
    expect(cashShortfall('6000000', items)).toBeNull();
    expect(cashShortfall('0', [])).toBeNull();
  });
});
