import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { periodTotals } from '@monvora/finance';
import type { OverviewDto } from '@monvora/shared';
import { previousRange } from '../src/modules/overview/overview.service.js';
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

async function categoryId(userId: string, key: string): Promise<string> {
  const { rows } = await ctx.testDb.client.query<{ id: string }>(
    'select id from app.transaction_categories where user_id = $1 and system_key = $2',
    [userId, key],
  );
  return rows[0]!.id;
}

async function overview(api: Api, query = ''): Promise<OverviewDto> {
  const res = await api.get(`/api/overview${query}`);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.data;
}

describe('previousRange', () => {
  it('compares a running period with the same point in the one before', () => {
    expect(previousRange('month', '2026-11-01', '2026-11-30', '2026-11-16')).toEqual({
      from: '2026-10-01',
      to: '2026-10-16',
      partial: true,
    });
    // March 31st has no February counterpart: stop at the end of February.
    expect(previousRange('month', '2027-03-01', '2027-03-31', '2027-03-31')).toEqual({
      from: '2027-02-01',
      to: '2027-02-28',
      partial: true,
    });
    expect(previousRange('week', '2026-11-16', '2026-11-22', '2026-11-16')).toEqual({
      from: '2026-11-09',
      to: '2026-11-09',
      partial: true,
    });
  });

  it('compares finished periods in full', () => {
    expect(previousRange('last_month', '2026-10-01', '2026-10-31', '2026-11-16')).toEqual({
      from: '2026-09-01',
      to: '2026-09-30',
      partial: false,
    });
    expect(previousRange('custom', '2026-10-10', '2026-10-19', '2026-11-16')).toEqual({
      from: '2026-09-30',
      to: '2026-10-09',
      partial: false,
    });
    expect(previousRange('year', '2026-01-01', '2026-12-31', '2027-02-01')).toMatchObject({
      from: '2025-01-01',
      to: '2025-12-31',
    });
  });
});

describe('overview', () => {
  it('starts empty with first-run hints', async () => {
    const { api } = await ctx.onboardedUser();
    const data = await overview(api);
    expect(data).toMatchObject({
      period: 'month',
      from: '2026-11-01',
      to: '2026-11-30',
      today: '2026-11-16',
      currency: 'IDR',
      statement: { income: '0.0000', expenses: '0.0000', net: '0.0000', transactionCount: 0 },
      spending: { total: '0.0000', categories: [], other: null },
      budgets: [],
      recent: [],
      hasTransactions: false,
    });
    expect(data.accounts.summary).toMatchObject({ net: '1000000.0000' });
    expect(data.accounts.list).toHaveLength(1);
  });

  it('builds the statement, comparison, category spending and lists from real data', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    const key = (k: string) => categoryId(user.userId, k);
    const groceries = await key('groceries');
    const fresh = (
      await api.post('/api/categories', {
        name: 'Fresh market',
        kind: 'expense',
        parentId: groceries,
      })
    ).body.data.id as string;
    const wallet = (
      await api.post('/api/accounts', { name: 'Cash', kind: 'cash', openingBalance: '0' })
    ).body.data.id as string;

    const rows: {
      type: 'income' | 'expense' | 'transfer';
      key?: string;
      categoryId?: string;
      amount: string;
      on: string;
    }[] = [
      { type: 'income', key: 'salary', amount: '10000000', on: '2026-11-01' },
      { type: 'expense', categoryId: groceries, amount: '400000', on: '2026-11-02' },
      { type: 'expense', categoryId: fresh, amount: '150000', on: '2026-11-03' },
      { type: 'expense', key: 'housing', amount: '3500000', on: '2026-11-01' },
      { type: 'expense', key: 'transport', amount: '300000', on: '2026-11-05' },
      { type: 'expense', key: 'eating_out', amount: '250000', on: '2026-11-06' },
      { type: 'expense', key: 'utilities', amount: '200000', on: '2026-11-07' },
      { type: 'expense', key: 'health', amount: '120000', on: '2026-11-08' },
      { type: 'expense', key: 'entertainment', amount: '90000', on: '2026-11-09' },
      { type: 'expense', key: 'education', amount: '60000.5', on: '2026-11-10' },
      { type: 'transfer', amount: '700000', on: '2026-11-11' },
      // Last month: inside the comparison window (1–16 Oct) and outside it.
      { type: 'expense', key: 'housing', amount: '3500000', on: '2026-10-01' },
      { type: 'expense', key: 'transport', amount: '999999', on: '2026-10-25' },
      // Dated after today: in the month, but not "recent".
      { type: 'expense', key: 'travel', amount: '1000000', on: '2026-11-25' },
    ];
    for (const r of rows) {
      const body =
        r.type === 'transfer'
          ? {
              type: 'transfer',
              accountId,
              counterAccountId: wallet,
              amount: r.amount,
              occurredOn: r.on,
            }
          : {
              type: r.type,
              accountId,
              categoryId: r.categoryId ?? (await key(r.key!)),
              amount: r.amount,
              occurredOn: r.on,
            };
      expect((await api.post('/api/transactions', body)).status).toBe(201);
    }

    const data = await overview(api);
    const november = rows.filter((r) => r.on.startsWith('2026-11'));
    const expected = periodTotals(november.map((r) => ({ type: r.type, baseAmount: r.amount })));
    expect(data.statement).toEqual({
      income: expected.income,
      expenses: expected.expenses,
      net: expected.net,
      transactionCount: 11,
      transferCount: 1,
      unconvertedCount: 0,
    });
    expect(data.statement.expenses).toBe('6070000.5000');
    expect(data.previous).toEqual({
      from: '2026-10-01',
      to: '2026-10-16',
      partial: true,
      income: '0.0000',
      expenses: '3500000.0000',
      net: '-3500000.0000',
      incomeChange: '10000000.0000',
      expensesChange: '2570000.5000',
    });

    // Fresh market rolls up into Groceries; the top six, then the rest.
    expect(data.spending.total).toBe('6070000.5000');
    expect(data.spending.categories.map((c) => [c.name, c.amount, c.count])).toEqual([
      ['Housing', '3500000.0000', 1],
      ['Travel', '1000000.0000', 1],
      ['Groceries', '550000.0000', 2],
      ['Transport', '300000.0000', 1],
      ['Eating out', '250000.0000', 1],
      ['Utilities', '200000.0000', 1],
    ]);
    expect(data.spending.other).toMatchObject({
      amount: '270000.5000',
      count: 3,
      categoryCount: 3,
    });
    const shares = data.spending.categories.reduce(
      (s, c) => s + c.share,
      data.spending.other!.share,
    );
    expect(shares).toBeCloseTo(1, 10);

    expect(data.recent).toHaveLength(6);
    expect(data.recent.every((t) => t.occurredOn <= '2026-11-16')).toBe(true);
    expect(data.recent[0]!.occurredOn).toBe('2026-11-11');
    expect(data.hasTransactions).toBe(true);
    expect(data.accounts.summary.net).toBe('430000.5000');
  });

  it('orders budgets by urgency', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    const make = async (name: string, key: string, amount: string, spend: string) => {
      const category = await categoryId(user.userId, key);
      await api.post('/api/budgets', { name, period: 'month', categoryIds: [category], amount });
      await api.post('/api/transactions', {
        type: 'expense',
        accountId,
        categoryId: category,
        amount: spend,
        occurredOn: '2026-11-10',
      });
    };
    await make('Calm', 'health', '1000000', '100000');
    await make('Over', 'transport', '100000', '150000');
    await make('Close', 'eating_out', '100000', '85000');
    await make('Fast', 'shopping', '1000000', '700000');
    const data = await overview(api);
    expect(data.budgets.map((b) => [b.name, b.current.status])).toEqual([
      ['Over', 'over'],
      ['Close', 'near_limit'],
      ['Fast', 'spending_fast'],
      ['Calm', 'on_track'],
    ]);
  });

  it('supports presets and validated custom ranges', async () => {
    const { api } = await ctx.onboardedUser();
    expect(await overview(api, '?period=week')).toMatchObject({
      from: '2026-11-16',
      to: '2026-11-22',
    });
    expect(await overview(api, '?period=last_month')).toMatchObject({
      from: '2026-10-01',
      to: '2026-10-31',
      previous: { from: '2026-09-01', to: '2026-09-30', partial: false },
    });
    expect(await overview(api, '?period=year')).toMatchObject({
      from: '2026-01-01',
      to: '2026-12-31',
      previous: { from: '2025-01-01', to: '2025-11-16', partial: true },
    });
    expect(await overview(api, '?period=custom&from=2026-10-10&to=2026-10-19')).toMatchObject({
      from: '2026-10-10',
      to: '2026-10-19',
      previous: { from: '2026-09-30', to: '2026-10-09' },
    });
    for (const bad of [
      '?period=custom',
      '?period=custom&from=2026-10-10',
      '?period=custom&from=2026-10-10&to=2026-10-01',
      '?period=custom&from=2020-01-01&to=2026-01-01',
      '?period=decade',
      '?period=custom&from=2026-02-30&to=2026-03-01',
    ]) {
      expect((await api.get(`/api/overview${bad}`)).status, bad).toBe(400);
    }
  });

  it('only ever shows the signed-in user’s data', async () => {
    const a = await ctx.onboardedUser();
    const b = await ctx.onboardedUser();
    await a.api.post('/api/transactions', {
      type: 'expense',
      accountId: a.accountId,
      categoryId: await categoryId(a.user.userId, 'groceries'),
      amount: '50000',
      occurredOn: '2026-11-10',
    });
    const data = await overview(b.api);
    expect(data.statement.transactionCount).toBe(0);
    expect(data.recent).toHaveLength(0);
    expect(data.hasTransactions).toBe(false);
    expect((await ctx.as({ ...b.user, token: 'nope' }).get('/api/overview')).status).toBe(401);
  });
});

describe('spending pace, what is due soon and the net worth trend', () => {
  const post = async (api: Api, body: Record<string, unknown>) => {
    const res = await api.post('/api/transactions', body);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.data as { id: string };
  };

  it('adds spending up day by day for this month so far and all of last month', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    const food = await categoryId(user.userId, 'groceries');
    const savings = (await api.post('/api/accounts', { name: 'Savings', kind: 'savings' })).body
      .data.id as string;
    const spend = (amount: string, occurredOn: string) =>
      post(api, { type: 'expense', accountId, categoryId: food, amount, occurredOn });
    await spend('100000', '2026-10-01');
    await spend('50000', '2026-10-31');
    await spend('20000', '2026-11-01');
    await spend('30000', '2026-11-01');
    await spend('15000.5', '2026-11-16');
    await spend('99000', '2026-11-17'); // tomorrow: not part of "so far"
    // Transfers are never spending.
    await post(api, {
      type: 'transfer',
      accountId,
      counterAccountId: savings,
      amount: '400000',
      occurredOn: '2026-11-02',
    });

    const o = await overview(api);
    expect(o.pace).not.toBeNull();
    const pace = o.pace!;
    expect(pace.days).toBe(30);
    expect(pace.current).toHaveLength(16); // 1–16 November
    expect(pace.current[0]).toBe('50000.0000');
    expect(pace.current[14]).toBe('50000.0000');
    expect(pace.current[15]).toBe('65000.5000');
    expect(pace.previous).toHaveLength(31); // all of October
    expect(pace.previous[0]).toBe('100000.0000');
    expect(pace.previous[30]).toBe('150000.0000');
    expect([pace.previousFrom, pace.previousTo]).toEqual(['2026-10-01', '2026-10-31']);
    // The headline comparison still uses the same point last month.
    expect(o.previous.expenses).toBe('100000.0000');

    const last = await overview(api, '?period=last_month');
    expect(last.pace!.current).toHaveLength(31);
    expect(last.pace!.previous).toHaveLength(30); // September
    const long = await overview(api, '?period=custom&from=2025-01-01&to=2026-11-16');
    expect(long.pace).toBeNull();
  });

  it('totals recurring expenses and debt payments due within a week, never income or transfers', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    const rule = async (body: Record<string, unknown>) => {
      const res = await api.post('/api/recurring', {
        frequency: 'monthly',
        interval: 1,
        confirmFirst: false,
        ...body,
      });
      expect(res.status, JSON.stringify(res.body)).toBe(201);
    };
    const savings = (await api.post('/api/accounts', { name: 'Savings', kind: 'savings' })).body
      .data.id as string;
    await rule({
      type: 'expense',
      accountId,
      categoryId: await categoryId(user.userId, 'housing'),
      amount: '3200000',
      startDate: '2026-11-18',
      description: 'Rent',
    });
    await rule({
      type: 'income',
      accountId,
      categoryId: await categoryId(user.userId, 'salary'),
      amount: '15000000',
      startDate: '2026-11-20',
    });
    await rule({
      type: 'transfer',
      accountId,
      counterAccountId: savings,
      amount: '2000000',
      startDate: '2026-11-19',
    });
    await rule({
      type: 'expense',
      accountId,
      categoryId: await categoryId(user.userId, 'utilities'),
      amount: '400000',
      startDate: '2026-11-30', // later than a week: not due soon
    });
    const card = (
      await api.post('/api/accounts', {
        name: 'Card',
        kind: 'credit_card',
        openingBalance: '-1000000',
      })
    ).body.data.id as string;
    expect(
      (await api.put(`/api/debts/${card}/terms`, { minimumPayment: '150000', dueDay: 20 })).status,
    ).toBe(200);

    const o = await overview(api);
    expect(o.dueSoon).toEqual({
      total: '3350000.0000',
      count: 2,
      unpricedCount: 0,
      next: { date: '2026-11-18', label: 'Rent' },
    });
  });

  it('draws a year of month-end net worth, from the first month with records', async () => {
    const { api } = await ctx.onboardedUser({
      firstAccount: {
        name: 'BCA Payroll',
        kind: 'bank',
        openingBalance: '1000000',
        openingDate: '2026-08-10',
      },
    });
    const o = await overview(api);
    expect(o.netWorth.trend.map((p) => p.date)).toEqual([
      '2026-08-31',
      '2026-09-30',
      '2026-10-31',
      '2026-11-16',
    ]);
    expect(o.netWorth.trend.every((p) => p.net === '1000000.0000')).toBe(true);
  });
});
