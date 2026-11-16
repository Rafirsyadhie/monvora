import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AccountDto, AnalyticsDto } from '@monvora/shared';
import { createTestContext, type TestContext } from './context.js';

let ctx: TestContext;
beforeAll(async () => {
  // Monday 16 November 2026, noon in Jakarta.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-16T05:00:00Z'));
  ctx = await createTestContext();
});
afterAll(async () => {
  await ctx.close();
  vi.useRealTimers();
});

type Api = ReturnType<TestContext['as']>;

async function seed(api: Api, bca: string) {
  const { categories } = (await api.get('/api/categories')).body.data as {
    categories: { id: string; systemKey: string }[];
  };
  const cat = (key: string) => categories.find((c) => c.systemKey === key)!.id;
  const post = async (body: Record<string, unknown>) => {
    const res = await api.post('/api/transactions', body);
    if (res.status !== 201) throw new Error(`${res.status} ${JSON.stringify(res.body)}`);
  };
  const income = (amount: string, occurredOn: string) =>
    post({ type: 'income', accountId: bca, categoryId: cat('salary'), amount, occurredOn });
  const spend = (key: string, amount: string, occurredOn: string) =>
    post({ type: 'expense', accountId: bca, categoryId: cat(key), amount, occurredOn });

  await income('10000000', '2026-08-25');
  await spend('housing', '4000000', '2026-08-01');
  await spend('groceries', '3000000', '2026-08-10');

  await income('10000000', '2026-09-25');
  await spend('housing', '4000000', '2026-09-01');
  await spend('groceries', '3500000', '2026-09-08');
  await spend('eating_out', '1000000', '2026-09-12');
  await spend('transport', '2000000', '2026-09-20');

  await income('12000000', '2026-10-25');
  await spend('housing', '4000000', '2026-10-01');
  await spend('groceries', '2000000', '2026-10-05');
  await spend('eating_out', '1500000', '2026-10-14');

  await spend('housing', '4000000', '2026-11-01');
  await spend('groceries', '1000000', '2026-11-03');
  await spend('eating_out', '500000', '2026-11-10');
  await spend('groceries', '200000', '2026-11-28'); // dated later this month

  // A transfer is never income or spending.
  const savings = (
    await api.post('/api/accounts', { name: 'Jago', kind: 'savings', openingBalance: '0' })
  ).body.data as AccountDto;
  await post({
    type: 'transfer',
    accountId: bca,
    counterAccountId: savings.id,
    amount: '1000000',
    occurredOn: '2026-10-26',
  });

  // No rate available: kept out of the totals and counted.
  const wise = (
    await api.post('/api/accounts', {
      name: 'Wise USD',
      kind: 'bank',
      currency: 'USD',
      openingBalance: '0',
    })
  ).body.data as AccountDto;
  ctx.rates.failing = true;
  try {
    await post({
      type: 'expense',
      accountId: wise.id,
      categoryId: cat('shopping'),
      amount: '10',
      occurredOn: '2026-10-20',
    });
  } finally {
    ctx.rates.failing = false;
  }
}

describe('analytics', () => {
  it('summarises income, spending and cash flow by month, without transfers', async () => {
    const { api, accountId } = await ctx.onboardedUser();
    await seed(api, accountId);
    const res = await api.get('/api/analytics?months=6');
    expect(res.status).toBe(200);
    const a = res.body.data as AnalyticsDto;

    expect(a).toMatchObject({
      currency: 'IDR',
      today: '2026-11-16',
      range: 6,
      unconvertedCount: 1,
    });
    expect(a.months.map((m) => [m.month, m.income, m.expenses, m.net, m.partial])).toEqual([
      ['2026-06', '0.0000', '0.0000', '0.0000', false],
      ['2026-07', '0.0000', '0.0000', '0.0000', false],
      ['2026-08', '10000000.0000', '7000000.0000', '3000000.0000', false],
      ['2026-09', '10000000.0000', '10500000.0000', '-500000.0000', false],
      ['2026-10', '12000000.0000', '7500000.0000', '4500000.0000', false],
      ['2026-11', '0.0000', '5700000.0000', '-5700000.0000', true],
    ]);
    expect(a.months[2]!.savingsRate).toBeCloseTo(0.3);
    expect(a.months[4]!).toMatchObject({ transactionCount: 5, unconvertedCount: 1 });
    expect(a.months[5]!.savingsRate).toBeNull();

    // November so far against 1–16 October (the salary on the 25th isn't in yet).
    expect(a.focus).toMatchObject({
      month: '2026-11',
      partial: true,
      income: '0.0000',
      expenses: '5700000.0000',
      net: '-5700000.0000',
      previous: {
        month: '2026-10',
        from: '2026-10-01',
        to: '2026-10-16',
        income: '0.0000',
        expenses: '7500000.0000',
        net: '-7500000.0000',
      },
    });
    expect(a.focus.changes.expenses).toEqual({ amount: '-1800000.0000', percent: -0.24 });
    expect(a.focus.changes.income).toEqual({ amount: '0.0000', percent: null });
    expect(a.focus.changes.net.amount).toBe('1800000.0000');
    expect(a.focus.changes.net.percent).toBeCloseTo(0.24);
    expect(a.focus.categories.map((c) => [c.name, c.amount, c.previous, c.change.amount])).toEqual([
      ['Housing', '4000000.0000', '4000000.0000', '0.0000'],
      ['Groceries', '1200000.0000', '2000000.0000', '-800000.0000'],
      ['Eating out', '500000.0000', '1500000.0000', '-1000000.0000'],
    ]);
    expect(a.focus.categories[0]!.share).toBeCloseTo(4 / 5.7);

    expect(a.performance).toEqual({
      monthsWithData: 3,
      totalIncome: '32000000.0000',
      totalExpenses: '25000000.0000',
      totalNet: '7000000.0000',
      averageIncome: '10666666.6667',
      averageExpenses: '8333333.3333',
      averageNet: '2333333.3333',
      savingsRate: 0.21875,
      bestMonth: { month: '2026-10', net: '4500000.0000' },
      worstMonth: { month: '2026-09', net: '-500000.0000' },
      positiveMonths: 2,
    });

    expect(a.topCategories.map((c) => [c.name, c.total, c.monthlyAverage])).toEqual([
      ['Housing', '16000000.0000', '4000000.0000'],
      ['Groceries', '9700000.0000', '2833333.3333'],
      ['Eating out', '3000000.0000', '833333.3333'],
      ['Transport', '2000000.0000', '666666.6667'],
    ]);
    expect(a.topCategories[1]!.series).toEqual([
      '0.0000',
      '0.0000',
      '3000000.0000',
      '3500000.0000',
      '2000000.0000',
      '1200000.0000',
    ]);
    expect(a.topCategories[0]!.share).toBeCloseTo(16 / 30.7);
  });

  it('compares a past month with the whole month before', async () => {
    const { api, accountId } = await ctx.onboardedUser();
    await seed(api, accountId);
    const a = (await api.get('/api/analytics?month=2026-10')).body.data as AnalyticsDto;
    expect(a.range).toBe(12);
    expect(a.months).toHaveLength(12);
    expect(a.focus).toMatchObject({
      month: '2026-10',
      partial: false,
      income: '12000000.0000',
      expenses: '7500000.0000',
      previous: {
        from: '2026-09-01',
        to: '2026-09-30',
        income: '10000000.0000',
        expenses: '10500000.0000',
      },
    });
    // Transport was spent on in September only: listed with nothing this month.
    expect(a.focus.categories.at(-1)).toMatchObject({
      name: 'Transport',
      amount: '0.0000',
      previous: '2000000.0000',
      change: { amount: '-2000000.0000', percent: -1 },
    });
  });

  it('has nothing to average for a new user', async () => {
    const { api } = await ctx.onboardedUser();
    const a = (await api.get('/api/analytics')).body.data as AnalyticsDto;
    expect(a.months.every((m) => m.net === '0.0000')).toBe(true);
    expect(a.performance).toMatchObject({ monthsWithData: 0, averageNet: null, bestMonth: null });
    expect(a.topCategories).toEqual([]);
    expect(a.focus.categories).toEqual([]);
  });

  it('validates the range and month, and keeps data private', async () => {
    const { api } = await ctx.onboardedUser();
    expect((await api.get('/api/analytics?months=7')).status).toBe(400);
    expect((await api.get('/api/analytics?month=2026-13')).status).toBe(400);
    const future = await api.get('/api/analytics?month=2026-12');
    expect(future.status).toBe(400);
    expect(future.body.error.details[0].path).toBe('month');

    const owner = await ctx.onboardedUser();
    await seed(owner.api, owner.accountId);
    const other = (await api.get('/api/analytics')).body.data as AnalyticsDto;
    expect(other.performance.monthsWithData).toBe(0);
    expect(other.months.at(-1)!.expenses).toBe('0.0000');
  });
});
