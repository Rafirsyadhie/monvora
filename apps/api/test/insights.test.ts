import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AccountDto, InsightDto, InsightsDto } from '@monvora/shared';
import { createTestContext, type TestContext } from './context.js';

let ctx: TestContext;
beforeAll(async () => {
  // Monday 16 November 2026, noon in Jakarta: the last complete month is October.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-16T05:00:00Z'));
  ctx = await createTestContext();
});
afterAll(async () => {
  await ctx.close();
  vi.useRealTimers();
});

type Api = ReturnType<TestContext['as']>;

async function helpers(api: Api, accountId: string) {
  const { categories } = (await api.get('/api/categories')).body.data as {
    categories: { id: string; systemKey: string | null }[];
  };
  const cat = (key: string) => categories.find((c) => c.systemKey === key)!.id;
  const post = async (body: Record<string, unknown>) => {
    const res = await api.post('/api/transactions', body);
    if (res.status !== 201) throw new Error(`${res.status} ${JSON.stringify(res.body)}`);
  };
  return {
    cat,
    income: (amount: string, occurredOn: string) =>
      post({
        type: 'income',
        accountId,
        categoryId: cat('salary'),
        amount,
        occurredOn,
        description: 'Salary',
      }),
    spend: (key: string, amount: string, occurredOn: string, description = '') =>
      post({ type: 'expense', accountId, categoryId: cat(key), amount, occurredOn, description }),
  };
}

const byRule = (r: InsightsDto, rule: InsightDto['rule']) =>
  r.insights.filter((i) => i.rule === rule);

describe('insights', () => {
  it('finds changes, large expenses and regular payments in an established history', async () => {
    const { api, accountId } = await ctx.onboardedUser();
    const { cat, income, spend } = await helpers(api, accountId);
    for (const month of ['07', '08', '09']) {
      await income('10000000', `2026-${month}-25`);
      await spend('housing', '4000000', `2026-${month}-01`, 'Rent');
      await spend('groceries', '2000000', `2026-${month}-08`, 'Groceries');
      await spend('eating_out', '500000', `2026-${month}-10`, 'Dinner');
      await spend('eating_out', '500000', `2026-${month}-20`, 'Dinner');
    }
    for (const month of ['08', '09', '10']) {
      await spend('subscriptions', '54990', `2026-${month}-05`, 'Spotify');
      await spend('subscriptions', '186000', `2026-${month}-06`, 'Netflix');
    }
    await income('7000000', '2026-10-25');
    await spend('housing', '4000000', '2026-10-01', 'Rent');
    await spend('groceries', '1200000', '2026-10-08', 'Groceries');
    await spend('eating_out', '500000', '2026-10-10', 'Dinner');
    await spend('eating_out', '1100000', '2026-10-14', 'Dinner');
    await spend('travel', '3000000', '2026-10-18', 'Bali');
    await spend('eating_out', '2000000', '2026-11-08', 'Anniversary dinner');
    // Netflix is already set up as recurring, so it isn't suggested.
    await api.post('/api/recurring', {
      type: 'expense',
      accountId,
      categoryId: cat('subscriptions'),
      amount: '186000',
      description: 'Netflix',
      frequency: 'monthly',
      startDate: '2026-12-06',
    });

    const res = await api.get('/api/insights');
    expect(res.status).toBe(200);
    const r = res.body.data as InsightsDto;
    expect(r.history).toEqual({ completeMonths: 4, trendsReady: true });
    expect(r.insights.map((i) => [i.rule, i.tone])).toEqual([
      ['spending_change', 'attention'],
      ['income_drop', 'attention'],
      ['category_change', 'attention'],
      ['large_expense', 'info'],
      ['possible_subscription', 'info'],
      ['possible_subscription', 'info'],
      ['category_change', 'positive'],
    ]);

    const spending = byRule(r, 'spending_change')[0] as Extract<
      InsightDto,
      { rule: 'spending_change' | 'income_drop' }
    >;
    // Oct 10.040.990 against (7.000.000 + 7.240.990 + 7.240.990) / 3.
    expect(spending).toMatchObject({
      month: '2026-10',
      amount: '10040990.0000',
      average: '7160660.0000',
      change: { amount: '2880330.0000' },
      basis: { from: '2026-07-01', to: '2026-10-31', transactionCount: 27 },
    });
    expect(spending.change.percent).toBeCloseTo(0.4022, 3);
    expect(spending.href).toBe(
      '/app/transactions?period=custom&from=2026-10-01&to=2026-10-31&type=expense',
    );

    expect(byRule(r, 'income_drop')[0]).toMatchObject({
      amount: '7000000.0000',
      average: '10000000.0000',
      change: { percent: -0.3 },
    });

    const [up, down] = byRule(r, 'category_change') as Extract<
      InsightDto,
      { rule: 'category_change' }
    >[];
    expect(up).toMatchObject({
      category: { name: 'Eating out' },
      amount: '1600000.0000',
      average: '1000000.0000',
      change: { percent: 0.6 },
    });
    expect(up!.history.map((h) => h.amount)).toEqual([
      '1000000.0000',
      '1000000.0000',
      '1000000.0000',
    ]);
    expect(up!.href).toContain(`category=${cat('eating_out')}`);
    expect(down).toMatchObject({
      category: { name: 'Groceries' },
      change: { amount: '-800000.0000', percent: -0.4 },
    });

    expect(byRule(r, 'large_expense')[0]).toMatchObject({
      transaction: {
        description: 'Anniversary dinner',
        date: '2026-11-08',
        amount: '2000000.0000',
      },
      category: { name: 'Eating out' },
      median: '500000.0000',
      multiple: 4,
      historyCount: 8,
    });
    // Rent (once a month, same amount) and Spotify; Netflix is already recurring, dinners happen twice a month.
    expect(byRule(r, 'possible_subscription')).toMatchObject([
      { description: 'Rent', averageAmount: '4000000.0000' },
      {
        description: 'Spotify',
        averageAmount: '54990.0000',
        occurrences: [{ month: '2026-08' }, { month: '2026-09' }, { month: '2026-10' }],
      },
    ]);
    expect(
      r.insights.some((i) => i.rule === 'cash_flow_streak' || i.rule === 'cash_shortfall'),
    ).toBe(false);
  });

  it('says nothing without enough history', async () => {
    const { api, accountId } = await ctx.onboardedUser();
    const { spend } = await helpers(api, accountId);
    await spend('groceries', '500000', '2026-11-02');
    await spend('groceries', '5000000', '2026-11-10');
    const r = (await api.get('/api/insights')).body.data as InsightsDto;
    expect(r).toMatchObject({ insights: [], history: { completeMonths: 0, trendsReady: false } });
  });

  it('warns when bills due in the next 14 days exceed everyday money', async () => {
    const { api, accountId } = await ctx.onboardedUser(); // BCA Payroll holds Rp 1.000.000
    const { cat } = await helpers(api, accountId);
    await api.post('/api/recurring', {
      type: 'expense',
      accountId,
      categoryId: cat('housing'),
      amount: '4500000',
      description: 'Rent',
      frequency: 'monthly',
      startDate: '2026-11-20',
    });
    const card = (
      await api.post('/api/accounts', {
        name: 'BNI Card',
        kind: 'credit_card',
        openingBalance: '-2000000',
      })
    ).body.data as AccountDto;
    await api.put(`/api/debts/${card.id}/terms`, { dueDay: 25, minimumPayment: '500000' });
    // Charged to the card, not paid from cash: not an outflow.
    await api.post('/api/recurring', {
      type: 'expense',
      accountId: card.id,
      categoryId: cat('subscriptions'),
      amount: '186000',
      description: 'Netflix',
      frequency: 'monthly',
      startDate: '2026-11-21',
    });
    const r = (await api.get('/api/insights')).body.data as InsightsDto;
    expect(r.insights).toHaveLength(1);
    expect(r.insights[0]).toMatchObject({
      rule: 'cash_shortfall',
      tone: 'attention',
      days: 14,
      available: '1000000.0000',
      outflows: '5000000.0000',
      shortfall: '4000000.0000',
      items: [
        { date: '2026-11-20', label: 'Rent', amount: '4500000.0000' },
        { date: '2026-11-25', label: 'BNI Card minimum payment', amount: '500000.0000' },
      ],
      basis: { from: '2026-11-16', to: '2026-11-29', transactionCount: 2 },
      href: '/app/calendar',
    });
  });

  it('notices spending above income month after month, before trends are ready', async () => {
    const { api, accountId } = await ctx.onboardedUser();
    const { income, spend } = await helpers(api, accountId);
    await income('8000000', '2026-08-25');
    await spend('housing', '4000000', '2026-08-01');
    await income('8000000', '2026-09-25');
    await spend('housing', '9000000', '2026-09-01');
    await income('8000000', '2026-10-25');
    await spend('housing', '9500000', '2026-10-01');
    const r = (await api.get('/api/insights')).body.data as InsightsDto;
    expect(r.history).toEqual({ completeMonths: 3, trendsReady: false });
    expect(r.insights.map((i) => i.rule)).toEqual(['cash_flow_streak']);
    expect(r.insights[0]).toMatchObject({
      months: [
        { month: '2026-09', net: '-1000000.0000' },
        { month: '2026-10', net: '-1500000.0000' },
      ],
      totalNet: '-2500000.0000',
      basis: { from: '2026-09-01', to: '2026-10-31', transactionCount: 4 },
    });

    const other = await ctx.onboardedUser();
    expect(((await other.api.get('/api/insights')).body.data as InsightsDto).insights).toEqual([]);
  });
});
