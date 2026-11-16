import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type {
  AccountsSummary,
  GoalDetail,
  GoalList,
  OverviewDto,
  TransactionList,
} from '@monvora/shared';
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

async function createGoal(api: Api, body: Record<string, unknown>): Promise<GoalDetail> {
  const res = await api.post('/api/goals', body);
  if (res.status !== 201) throw new Error(`${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data;
}

const contribute = (api: Api, id: string, kind: 'add' | 'withdraw', amount: string) =>
  api.post(`/api/goals/${id}/contributions`, { kind, amount, contributedOn: '2026-11-16' });

describe('savings goals', () => {
  it('tracks progress and the monthly amount needed, without touching any account', async () => {
    const { api } = await ctx.onboardedUser();
    const before = (await api.get('/api/accounts')).body.data.summary as AccountsSummary;
    const goal = await createGoal(api, {
      name: 'Emergency fund',
      targetAmount: '15000000',
      targetDate: '2027-05-16',
      initialAmount: '600000',
    });
    expect(goal).toMatchObject({
      allocated: '600000.0000',
      remaining: '14400000.0000',
      monthsLeft: 6,
      monthlyNeeded: '2400000.0000',
      status: 'active',
      currency: 'IDR',
      contributionCount: 1,
      contributions: [{ amount: '600000.0000', note: 'Starting amount' }],
    });
    expect(goal.progress).toBeCloseTo(0.04);

    // Earmarks move no money: balances, net worth and the ledger are unchanged.
    expect((await api.get('/api/accounts')).body.data.summary as AccountsSummary).toEqual(before);
    expect(((await api.get('/api/transactions')).body.data as TransactionList).totals.count).toBe(
      0,
    );
    const list = (await api.get('/api/goals')).body.data as GoalList;
    expect(list.earmarks).toEqual({
      currency: 'IDR',
      allocated: '600000.0000',
      available: '1000000.0000',
      free: '400000.0000',
      overAllocated: false,
    });
    const overview = (await api.get('/api/overview')).body.data as OverviewDto;
    expect(overview.accounts.summary.net).toBe('1000000.0000');
    expect(overview.earmarks.allocated).toBe('600000.0000');
    expect(overview.goals.map((g) => g.name)).toEqual(['Emergency fund']);
  });

  it('warns when more is set aside than the accounts hold', async () => {
    const { api } = await ctx.onboardedUser();
    await createGoal(api, { name: 'Car', targetAmount: '90000000', initialAmount: '1500000' });
    const list = (await api.get('/api/goals')).body.data as GoalList;
    expect(list.earmarks).toMatchObject({ free: '-500000.0000', overAllocated: true });
  });

  it('adds, takes back and undoes, never going below zero; reaching the target is recorded', async () => {
    const { api } = await ctx.onboardedUser();
    const goal = await createGoal(api, { name: 'Laptop', targetAmount: '12000000' });
    expect((await contribute(api, goal.id, 'withdraw', '1')).status).toBe(400);

    const reached = await contribute(api, goal.id, 'add', '12000000');
    expect(reached.body.data).toMatchObject({
      status: 'achieved',
      remaining: '0.0000',
      progress: 1,
    });
    expect(reached.body.data.achievedAt).not.toBeNull();

    const back = await contribute(api, goal.id, 'withdraw', '2000000');
    expect(back.body.data).toMatchObject({
      status: 'active',
      allocated: '10000000.0000',
      achievedAt: null,
    });
    const tooMuch = await contribute(api, goal.id, 'withdraw', '10000000.01');
    expect(tooMuch.status).toBe(400);
    expect(tooMuch.body.error.details[0]).toMatchObject({ path: 'amount' });
    expect((await contribute(api, goal.id, 'add', '0')).status).toBe(400);

    const entries = (back.body.data as GoalDetail).contributions;
    // Same date and (frozen test clock) same time, so find them by sign.
    const withdrawal = entries.find((c) => c.amount.startsWith('-'));
    const deposit = entries.find((c) => !c.amount.startsWith('-'));
    expect(withdrawal).toMatchObject({ amount: '-2000000.0000' });
    // Undoing the deposit would leave −2.000.000 set aside: refused.
    expect((await api.delete(`/api/goals/contributions/${deposit!.id}`)).status).toBe(409);
    const undone = await api.delete(`/api/goals/contributions/${withdrawal!.id}`);
    expect(undone.body.data).toMatchObject({ allocated: '12000000.0000', status: 'achieved' });
  });

  it('edits with locking and unique names; archives and deletes', async () => {
    const { api } = await ctx.onboardedUser();
    const trip = await createGoal(api, {
      name: 'Japan trip',
      targetAmount: '30000000',
      targetDate: '2027-04-01',
    });
    await createGoal(api, { name: 'Wedding', targetAmount: '80000000' });

    expect((await api.patch(`/api/goals/${trip.id}`, { name: 'wedding', version: 1 })).status).toBe(
      409,
    );
    expect(
      (await api.patch(`/api/goals/${trip.id}`, { targetAmount: '1', version: 9 })).status,
    ).toBe(409);
    const edited = await api.patch(`/api/goals/${trip.id}`, {
      targetAmount: '25000000',
      targetDate: null,
      version: 1,
    });
    expect(edited.body.data).toMatchObject({
      targetAmount: '25000000.0000',
      targetDate: null,
      monthlyNeeded: null,
      version: 2,
    });

    await contribute(api, trip.id, 'add', '500000');
    const archived = await api.post(`/api/goals/${trip.id}/archive`, { version: 2 });
    expect(archived.body.data.status).toBe('archived');
    const list = (await api.get('/api/goals')).body.data as GoalList;
    expect(list.goals.map((g) => g.name)).toEqual(['Wedding']);
    expect(list.earmarks.allocated).toBe('0.0000');
    expect((await contribute(api, trip.id, 'add', '1000')).status).toBe(400);
    expect(
      ((await api.get('/api/goals?includeArchived=true')).body.data as GoalList).goals,
    ).toHaveLength(2);
    expect(
      (await api.post(`/api/goals/${trip.id}/unarchive`, { version: 3 })).body.data.status,
    ).toBe('active');

    expect((await api.delete(`/api/goals/${trip.id}`)).status).toBe(204);
    expect((await api.get(`/api/goals/${trip.id}`)).status).toBe(404);
  });

  it('validates goals and keeps them private', async () => {
    const a = await ctx.onboardedUser();
    const b = await ctx.onboardedUser();
    for (const bad of [
      { name: '', targetAmount: '1000' },
      { name: 'x', targetAmount: '0' },
      { name: 'x', targetAmount: '1000', targetDate: '2026-13-01' },
      { name: 'x', targetAmount: '1000', currency: 'USD' },
    ]) {
      expect((await a.api.post('/api/goals', bad)).status, JSON.stringify(bad)).toBe(400);
    }
    const goal = await createGoal(a.api, {
      name: 'House',
      targetAmount: '500000000',
      initialAmount: '1000',
    });
    expect((await b.api.get(`/api/goals/${goal.id}`)).status).toBe(404);
    expect((await b.api.patch(`/api/goals/${goal.id}`, { name: 'Mine', version: 1 })).status).toBe(
      404,
    );
    expect((await contribute(b.api, goal.id, 'add', '1000')).status).toBe(404);
    expect(
      (await b.api.delete(`/api/goals/contributions/${goal.contributions[0]!.id}`)).status,
    ).toBe(404);
    expect((await b.api.delete(`/api/goals/${goal.id}`)).status).toBe(404);
    expect(((await b.api.get('/api/goals')).body.data as GoalList).goals).toHaveLength(0);
  });
});
