import { describe, expect, it } from 'vitest';
import type { InsightDto } from '@monvora/shared';
import { describeInsight } from './describe';

const basis = { from: '2026-07-01', to: '2026-10-31', transactionCount: 27 };
const words = (i: InsightDto) => describeInsight(i, 'IDR', 'en-ID', 'en-GB');
/** Intl keeps amounts together with non-breaking spaces; compare words, not space kinds. */
const plain = (s: string) => s.replace(/\s/g, ' ');

describe('insight wording', () => {
  it('explains a category change with every figure behind it', () => {
    const t = words({
      id: 'x',
      rule: 'category_change',
      tone: 'attention',
      basis,
      href: '/app/transactions',
      category: { id: 'c', name: 'Eating out' },
      month: '2026-10',
      amount: '1600000.0000',
      average: '1000000.0000',
      change: { amount: '600000.0000', percent: 0.6 },
      history: [
        { month: '2026-07', amount: '1000000.0000' },
        { month: '2026-08', amount: '1000000.0000' },
        { month: '2026-09', amount: '1000000.0000' },
      ],
    });
    expect(t.title).toBe('Eating out was 60% higher in October 2026');
    expect(plain(t.detail)).toBe(
      'Rp 1.600.000 against an average of Rp 1.000.000 in Jul – Sept 2026.',
    );
    expect(plain(t.evidence.at(-1)!.value)).toBe('Rp 600.000 (+60%)');
    expect(plain(t.basis)).toBe('Based on 27 entries from 1 Jul – 31 Oct 2026.');
    expect(t.rule).toMatch(/25% or more/);
  });

  it('words spending going down as good news', () => {
    const t = words({
      id: 'x',
      rule: 'spending_change',
      tone: 'positive',
      basis,
      href: '/',
      month: '2026-10',
      amount: '6400000.0000',
      average: '8000000.0000',
      change: { amount: '-1600000.0000', percent: -0.2 },
      history: [],
    });
    expect(t.title).toBe('You spent 20% less in October 2026');
  });

  it('explains streaks, large expenses, subscriptions and shortfalls', () => {
    expect(
      plain(
        words({
          id: 'x',
          rule: 'cash_flow_streak',
          tone: 'attention',
          basis,
          href: '/',
          months: [
            { month: '2026-09', income: '8000000', expenses: '9000000', net: '-1000000' },
            { month: '2026-10', income: '8000000', expenses: '9500000', net: '-1500000' },
          ],
          totalNet: '-2500000.0000',
        }).detail,
      ),
    ).toBe('Sept and Oct: Rp 2.500.000 more went out than came in.');
    expect(
      words({
        id: 'x',
        rule: 'large_expense',
        tone: 'info',
        basis,
        href: '/',
        transaction: {
          id: 't',
          date: '2026-11-08',
          description: 'Anniversary dinner',
          amount: '2000000.0000',
        },
        category: { id: 'c', name: 'Eating out' },
        median: '500000.0000',
        multiple: 4,
        historyCount: 8,
      }).title,
    ).toBe('Anniversary dinner was 4× your usual Eating out spend');
    const sub = words({
      id: 'x',
      rule: 'possible_subscription',
      tone: 'info',
      basis,
      href: '/',
      description: 'Spotify',
      category: { id: 'c', name: 'Bills' },
      averageAmount: '54990.0000',
      occurrences: [
        { month: '2026-08', date: '2026-08-05', amount: '54990' },
        { month: '2026-09', date: '2026-09-05', amount: '54990' },
        { month: '2026-10', date: '2026-10-05', amount: '54990' },
      ],
    });
    expect(plain(sub.detail)).toBe(
      'About Rp 54.990 once a month in Aug, Sept and Oct. Set it up as recurring to see it coming.',
    );
    expect(sub.action).toEqual({ label: 'Set up as recurring', href: '/app/recurring' });
    const short = words({
      id: 'x',
      rule: 'cash_shortfall',
      tone: 'attention',
      href: '/app/calendar',
      basis: { from: '2026-11-16', to: '2026-11-29', transactionCount: 2 },
      days: 14,
      available: '1000000.0000',
      outflows: '5000000.0000',
      shortfall: '4000000.0000',
      items: [{ date: '2026-11-20', label: 'Rent', amount: '4500000.0000' }],
    });
    expect(plain(short.detail)).toBe(
      'Rp 5.000.000 is due by 29 Nov 2026; your cash, bank and e-wallet accounts hold Rp 1.000.000. That’s Rp 4.000.000 short.',
    );
    expect(plain(short.basis)).toBe('Based on 1 scheduled payment from 16 – 29 Nov 2026.');
  });
});
