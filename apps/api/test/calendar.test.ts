import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AccountDto, CalendarDto, CalendarEvent } from '@monvora/shared';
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

async function created<T>(res: { status: number; body: { data: T } }) {
  if (res.status !== 201 && res.status !== 200)
    throw new Error(`${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data;
}

async function seed(api: Api, bca: string) {
  const { categories } = (await api.get('/api/categories')).body.data as {
    categories: { id: string; systemKey: string }[];
  };
  const cat = (key: string) => categories.find((c) => c.systemKey === key)!.id;
  const savings = await created<AccountDto>(
    await api.post('/api/accounts', { name: 'Jago', kind: 'savings', openingBalance: '0' }),
  );
  const tx = (body: Record<string, unknown>) => api.post('/api/transactions', body).then(created);
  await tx({
    type: 'income',
    accountId: bca,
    categoryId: cat('salary'),
    amount: '10000000',
    occurredOn: '2026-11-02',
    description: 'Salary',
  });
  await tx({
    type: 'expense',
    accountId: bca,
    categoryId: cat('groceries'),
    amount: '500000',
    occurredOn: '2026-11-05',
  });
  await tx({
    type: 'transfer',
    accountId: bca,
    counterAccountId: savings.id,
    amount: '1000000',
    occurredOn: '2026-11-06',
  });
  await tx({
    type: 'expense',
    accountId: bca,
    categoryId: cat('groceries'),
    amount: '200000',
    occurredOn: '2026-11-28',
  });

  await created(
    await api.post('/api/recurring', {
      type: 'expense',
      accountId: bca,
      categoryId: cat('subscriptions'),
      amount: '186000',
      description: 'Netflix',
      frequency: 'monthly',
      startDate: '2026-11-20',
    }),
  );
  // Weekly, confirm first, started last Monday: 9 and 16 November wait for confirmation.
  await created(
    await api.post('/api/recurring', {
      type: 'expense',
      accountId: bca,
      categoryId: cat('eating_out'),
      amount: '150000',
      description: 'Team lunch',
      frequency: 'weekly',
      startDate: '2026-11-09',
      confirmFirst: true,
    }),
  );

  const card = await created<AccountDto>(
    await api.post('/api/accounts', {
      name: 'BNI Card',
      kind: 'credit_card',
      openingBalance: '-5000000',
    }),
  );
  await created(
    await api.put(`/api/debts/${card.id}/terms`, { dueDay: 25, minimumPayment: '500000' }),
  );

  await created(
    await api.post('/api/goals', {
      name: 'Laptop',
      targetAmount: '10000000',
      targetDate: '2026-11-30',
      initialAmount: '2500000',
    }),
  );
}

const summary = (e: CalendarEvent) => [e.date, e.kind, e.status, e.title];

describe('calendar', () => {
  it('shows a month of transactions, schedules, due dates and deadlines', async () => {
    const { api, accountId } = await ctx.onboardedUser();
    await seed(api, accountId);
    const res = await api.get('/api/calendar');
    expect(res.status).toBe(200);
    const c = res.body.data as CalendarDto;
    expect(c).toMatchObject({
      month: '2026-11',
      from: '2026-11-01',
      to: '2026-11-30',
      today: '2026-11-16',
      currency: 'IDR',
      weekStartsOn: 1,
    });
    expect(c.days).toHaveLength(30);
    expect(c.totals).toEqual({
      income: '10000000.0000',
      expenses: '700000.0000',
      net: '9300000.0000',
      transactionCount: 3,
    });

    const day = (d: string) => c.days.find((x) => x.date === d)!;
    expect(day('2026-11-02')).toMatchObject({ income: '10000000.0000', expenses: '0.0000' });
    expect(day('2026-11-05').expenses).toBe('500000.0000');
    // The transfer is on the calendar but is neither income nor spending.
    expect(day('2026-11-06')).toMatchObject({ income: '0.0000', expenses: '0.0000' });
    expect(day('2026-11-06').events[0]).toMatchObject({
      kind: 'transaction',
      type: 'transfer',
      detail: 'BCA Payroll → Jago',
    });

    const all = c.days.flatMap((d) => d.events).filter((e) => e.kind !== 'transaction');
    expect(all.map(summary)).toEqual([
      ['2026-11-09', 'recurring', 'pending', 'Team lunch'],
      ['2026-11-16', 'recurring', 'pending', 'Team lunch'],
      ['2026-11-20', 'recurring', 'scheduled', 'Netflix'],
      ['2026-11-23', 'recurring', 'scheduled', 'Team lunch'],
      ['2026-11-25', 'debt_due', 'due', 'BNI Card payment due'],
      ['2026-11-30', 'recurring', 'scheduled', 'Team lunch'],
      ['2026-11-30', 'goal_deadline', 'deadline', 'Laptop target date'],
    ]);
    expect(all.find((e) => e.kind === 'debt_due')).toMatchObject({
      amount: '500000.0000',
      detail: 'Minimum payment',
      currency: 'IDR',
    });
    expect(all.find((e) => e.kind === 'goal_deadline')).toMatchObject({
      detail: '25% set aside · still to save',
      amount: '7500000.0000',
    });
    expect(all.find((e) => e.status === 'pending')).toMatchObject({
      detail: 'BCA Payroll',
      amount: '150000.0000',
    });
    expect(all.find((e) => e.date === '2026-11-23')!.detail).toBe('BCA Payroll · confirm first');
    expect(day('2026-11-20').events[0]!.href).toMatch(/^\/app\/recurring\//);

    // Coming up: what's still waiting first, then the next 30 days. Never recorded transactions.
    expect(c.upcoming.slice(0, 5).map(summary)).toEqual([
      ['2026-11-09', 'recurring', 'pending', 'Team lunch'],
      ['2026-11-16', 'recurring', 'pending', 'Team lunch'],
      ['2026-11-20', 'recurring', 'scheduled', 'Netflix'],
      ['2026-11-23', 'recurring', 'scheduled', 'Team lunch'],
      ['2026-11-25', 'debt_due', 'due', 'BNI Card payment due'],
    ]);
    expect(c.upcoming.every((e) => e.kind !== 'transaction')).toBe(true);
    expect(c.upcoming.some((e) => e.date === '2026-12-14')).toBe(true);
    expect(c.upcoming.every((e) => e.date <= '2026-12-16')).toBe(true);
  });

  it('projects later months and keeps past months to what happened', async () => {
    const { api, accountId } = await ctx.onboardedUser();
    await seed(api, accountId);
    const dec = (await api.get('/api/calendar?month=2026-12')).body.data as CalendarDto;
    expect(dec.days).toHaveLength(31);
    const planned = dec.days.flatMap((d) => d.events).map(summary);
    expect(planned).toContainEqual(['2026-12-20', 'recurring', 'scheduled', 'Netflix']);
    expect(planned).toContainEqual(['2026-12-25', 'debt_due', 'due', 'BNI Card payment due']);
    expect(planned.filter((p) => p[3] === 'Team lunch')).toHaveLength(4);
    expect(dec.totals.transactionCount).toBe(0);

    const oct = (await api.get('/api/calendar?month=2026-10')).body.data as CalendarDto;
    expect(oct.days.flatMap((d) => d.events)).toEqual([]);
  });

  it('validates the month and keeps calendars private', async () => {
    const { api } = await ctx.onboardedUser();
    expect((await api.get('/api/calendar?month=2026-13')).status).toBe(400);
    expect((await api.get('/api/calendar?when=soon')).status).toBe(400);
    const owner = await ctx.onboardedUser();
    await seed(owner.api, owner.accountId);
    const mine = (await api.get('/api/calendar')).body.data as CalendarDto;
    expect(mine.days.flatMap((d) => d.events)).toEqual([]);
    expect(mine.upcoming).toEqual([]);
  });
});
