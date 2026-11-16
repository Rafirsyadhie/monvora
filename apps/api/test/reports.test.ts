import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AccountDto, ReportDto } from '@monvora/shared';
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

async function ok<T>(res: { status: number; body: { data: T } }) {
  if (res.status >= 300) throw new Error(`${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data;
}

async function seed(api: Api, bca: string) {
  await ok(await api.patch(`/api/accounts/${bca}`, { openingDate: '2026-01-01', version: 1 }));
  const { categories } = (await api.get('/api/categories')).body.data as {
    categories: { id: string; systemKey: string }[];
  };
  const cat = (key: string) => categories.find((c) => c.systemKey === key)!.id;
  const account = (body: Record<string, unknown>) =>
    api
      .post('/api/accounts', { openingDate: '2026-01-01', ...body })
      .then((r) => ok<AccountDto>(r));
  const jago = await account({ name: 'Jago', kind: 'savings', openingBalance: '0' });
  const card = await account({ name: 'BNI Card', kind: 'credit_card', openingBalance: '-5000000' });
  const tx = (body: Record<string, unknown>) => api.post('/api/transactions', body).then(ok);
  const spend = (key: string, amount: string, occurredOn: string) =>
    tx({ type: 'expense', accountId: bca, categoryId: cat(key), amount, occurredOn });

  await tx({
    type: 'income',
    accountId: bca,
    categoryId: cat('salary'),
    amount: '12000000',
    occurredOn: '2026-10-25',
  });
  await spend('housing', '4000000', '2026-10-01');
  await spend('groceries', '2000000', '2026-10-05');
  await spend('eating_out', '1500000', '2026-10-14');

  await spend('housing', '4000000', '2026-11-01');
  await spend('groceries', '1000000', '2026-11-03');
  await tx({
    type: 'income',
    accountId: bca,
    categoryId: cat('freelance'),
    amount: '3000000',
    occurredOn: '2026-11-10',
  });
  await spend('groceries', '200000', '2026-11-28');
  await tx({
    type: 'transfer',
    accountId: bca,
    counterAccountId: jago.id,
    amount: '1000000',
    occurredOn: '2026-11-02',
  });
  // A card payment: 1.000.000 moves to the card, 100.000 of it is interest.
  await ok(
    await api.post(`/api/debts/${card.id}/payments`, {
      fromAccountId: bca,
      total: '1000000',
      interest: '100000',
      paidOn: '2026-11-05',
    }),
  );
  await ok(
    await api.post('/api/goals', {
      name: 'Laptop',
      targetAmount: '10000000',
      initialAmount: '2500000',
    }),
  );
  await ok(
    await api.post('/api/budgets', {
      name: 'Groceries',
      period: 'month',
      categoryIds: [cat('groceries')],
      amount: '3000000',
    }),
  );
  return { jago, card };
}

describe('reports', () => {
  it('reports a running month against the same days of last month', async () => {
    const { api, accountId } = await ctx.onboardedUser();
    const { card } = await seed(api, accountId);
    const r = await ok<ReportDto>(await api.get('/api/reports'));

    expect(r).toMatchObject({
      period: 'month',
      key: '2026-11',
      from: '2026-11-01',
      to: '2026-11-30',
      partial: true,
      currency: 'IDR',
      owner: 'Rina Wijaya',
    });
    expect(r.summary).toEqual({
      income: '3000000.0000',
      expenses: '5300000.0000',
      net: '-2300000.0000',
      savingsRate: expect.closeTo(-0.7667, 3),
      transactionCount: 5,
      transferCount: 2,
      unconvertedCount: 0,
    });
    expect(r.previous).toMatchObject({
      from: '2026-10-01',
      to: '2026-10-16',
      partial: true,
      income: '0.0000',
      expenses: '7500000.0000',
    });
    expect(r.previous.changes.expenses).toEqual({
      amount: '-2200000.0000',
      percent: expect.closeTo(-0.2933, 3),
    });
    expect(r.income.map((l) => [l.name, l.amount, l.share])).toEqual([
      ['Freelance', '3000000.0000', 1],
    ]);
    expect(r.expenses.map((l) => [l.name, l.amount])).toEqual([
      ['Housing', '4000000.0000'],
      ['Groceries', '1200000.0000'],
      ['Interest', '100000.0000'],
    ]);
    expect(r.months).toBeNull();

    expect(r.accounts.map((a) => [a.name, a.opening, a.closing, a.change])).toEqual([
      ['BCA Payroll', '5500000.0000', '1300000.0000', '-4200000.0000'],
      ['Jago', '0.0000', '1000000.0000', '1000000.0000'],
      ['BNI Card', '-5000000.0000', '-4100000.0000', '900000.0000'],
    ]);
    expect(r.debts).toEqual([
      {
        accountId: card.id,
        name: 'BNI Card',
        currency: 'IDR',
        paid: '1000000.0000',
        interest: '100000.0000',
        fees: '0.0000',
        charges: '100000.0000',
        principal: '900000.0000',
        outstanding: '4100000.0000',
      },
    ]);
    expect(r.budgets).toMatchObject([
      {
        name: 'Groceries',
        start: '2026-11-01',
        end: '2026-11-30',
        limit: '3000000.0000',
        spent: '1200000.0000',
      },
    ]);
    expect(r.goals).toMatchObject([
      { name: 'Laptop', allocated: '2500000.0000', movedInPeriod: '2500000.0000' },
    ]);
    expect(r.largestExpenses.map((e) => [e.description || e.category, e.baseAmount])).toEqual([
      ['Housing', '4000000.0000'],
      ['Groceries', '1000000.0000'],
      ['Groceries', '200000.0000'],
      ['Interest · BNI Card', '100000.0000'],
    ]);
    // Transfers are neutral: net worth moved by exactly income − spending.
    expect(r.netWorth).toEqual({
      start: { date: '2026-10-31', net: '500000.0000' },
      end: { date: '2026-11-16', net: '-1800000.0000' },
      change: '-2300000.0000',
      missingRates: 0,
    });
  });

  it('closes a past month at its last day', async () => {
    const { api, accountId } = await ctx.onboardedUser();
    await seed(api, accountId);
    const r = await ok<ReportDto>(await api.get('/api/reports?month=2026-10'));
    expect(r).toMatchObject({ partial: false, from: '2026-10-01', to: '2026-10-31' });
    expect(r.summary).toMatchObject({
      income: '12000000.0000',
      expenses: '7500000.0000',
      net: '4500000.0000',
    });
    expect(r.previous).toMatchObject({ from: '2026-09-01', to: '2026-09-30', partial: false });
    expect(r.accounts.find((a) => a.name === 'BCA Payroll')).toMatchObject({
      opening: '1000000.0000',
      closing: '5500000.0000',
    });
    expect(r.debts).toMatchObject([
      { name: 'BNI Card', paid: '0.0000', outstanding: '5000000.0000' },
    ]);
    // The groceries budget only started in November.
    expect(r.budgets).toEqual([]);
    expect(r.netWorth.end).toEqual({ date: '2026-10-31', net: '500000.0000' });
  });

  it('reports a year month by month', async () => {
    const { api, accountId } = await ctx.onboardedUser();
    await seed(api, accountId);
    const r = await ok<ReportDto>(await api.get('/api/reports?period=year'));
    expect(r).toMatchObject({
      period: 'year',
      key: '2026',
      from: '2026-01-01',
      to: '2026-12-31',
      partial: true,
    });
    expect(r.summary).toMatchObject({
      income: '15000000.0000',
      expenses: '12800000.0000',
      net: '2200000.0000',
    });
    expect(r.months).toHaveLength(12);
    expect(r.months!.slice(9).map((m) => [m.month, m.net])).toEqual([
      ['2026-10', '4500000.0000'],
      ['2026-11', '-2300000.0000'],
      ['2026-12', '0.0000'],
    ]);
    expect(r.previous).toMatchObject({ from: '2025-01-01', to: '2025-11-16', income: '0.0000' });
    expect(r.budgets).toEqual([]); // only monthly budgets exist
    expect(r.netWorth.start).toEqual({ date: '2025-12-31', net: '0.0000' });
  });

  it('validates the period and keeps reports private', async () => {
    const { api } = await ctx.onboardedUser();
    const future = await api.get('/api/reports?month=2026-12');
    expect(future.status).toBe(400);
    expect(future.body.error.details[0].path).toBe('month');
    expect((await api.get('/api/reports?period=year&year=2027')).status).toBe(400);
    expect((await api.get('/api/reports?period=year&year=1999')).status).toBe(400);
    expect((await api.get('/api/reports?period=week')).status).toBe(400);

    const owner = await ctx.onboardedUser();
    await seed(owner.api, owner.accountId);
    const mine = await ok<ReportDto>(await api.get('/api/reports'));
    expect(mine.summary.transactionCount).toBe(0);
    expect(mine.largestExpenses).toEqual([]);
    expect(mine.goals).toEqual([]);
  });
});
