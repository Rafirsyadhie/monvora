import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { budgetProgress } from '@monvora/finance';
import type { BudgetDetail, BudgetDto, BudgetList, TransactionList } from '@monvora/shared';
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

async function createBudget(api: Api, body: Record<string, unknown>): Promise<BudgetDto> {
  const res = await api.post('/api/budgets', body);
  if (res.status !== 201)
    throw new Error(`Create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data;
}

async function spend(
  api: Api,
  accountId: string,
  categoryId: string,
  amount: string,
  occurredOn: string,
) {
  const res = await api.post('/api/transactions', {
    type: 'expense',
    accountId,
    categoryId,
    amount,
    occurredOn,
  });
  expect(res.status).toBe(201);
}

describe('budgets', () => {
  it('creates a monthly budget for the current month', async () => {
    const { user, api } = await ctx.onboardedUser();
    const groceries = await categoryId(user.userId, 'groceries');
    const budget = await createBudget(api, {
      name: 'Food',
      period: 'month',
      categoryIds: [groceries],
      amount: '3000000',
    });
    expect(budget).toMatchObject({
      name: 'Food',
      period: 'month',
      startDate: '2026-11-01',
      endDate: null,
      currency: 'IDR',
      alertThreshold: 80,
      categories: [{ id: groceries, name: 'Groceries', parentName: null, archived: false }],
      version: 1,
      current: {
        start: '2026-11-01',
        end: '2026-11-30',
        state: 'current',
        limit: '3000000.0000',
        spent: '0.0000',
        remaining: '3000000.0000',
        daysTotal: 30,
        daysLeft: 15,
        status: 'on_track',
        transactionCount: 0,
      },
    });
    expect(budget.current.elapsed).toBeCloseTo(16 / 30);
  });

  it('counts only covered expenses in the period, subcategories included, once', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    const groceries = await categoryId(user.userId, 'groceries');
    const eatingOut = await categoryId(user.userId, 'eating_out');
    const transport = await categoryId(user.userId, 'transport');
    const salary = await categoryId(user.userId, 'salary');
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

    // Parent and child both chosen: still counted once.
    const budget = await createBudget(api, {
      name: 'Food',
      period: 'month',
      categoryIds: [groceries, fresh, eatingOut],
      amount: '2000000',
    });
    await spend(api, accountId, groceries, '400000', '2026-11-02');
    await spend(api, wallet, fresh, '150000.50', '2026-11-10');
    await spend(api, accountId, eatingOut, '250000', '2026-11-16');
    await spend(api, accountId, transport, '99000', '2026-11-05'); // not covered
    await spend(api, accountId, groceries, '700000', '2026-10-31'); // last month
    await api.post('/api/transactions', {
      type: 'income',
      accountId,
      categoryId: salary,
      amount: '9000000',
      occurredOn: '2026-11-01',
    });
    await api.post('/api/transactions', {
      type: 'transfer',
      accountId,
      counterAccountId: wallet,
      amount: '300000',
      occurredOn: '2026-11-03',
    });

    const detail = (await api.get(`/api/budgets/${budget.id}`)).body.data as BudgetDetail;
    const reference = budgetProgress({
      limit: '2000000',
      spent: '800000.5',
      range: { start: '2026-11-01', end: '2026-11-30' },
      today: '2026-11-16',
      alertThreshold: 80,
    });
    expect(detail.current).toMatchObject({
      spent: reference.spent,
      remaining: reference.remaining,
      status: reference.status,
      projected: reference.projected,
      dailyAllowance: reference.dailyAllowance,
      transactionCount: 3,
    });
    expect(detail.current.spent).toBe('800000.5000');

    // The same rows through the transactions list.
    const listed = (
      await api.get(`/api/transactions?budgetId=${budget.id}&from=2026-11-01&to=2026-11-30`)
    ).body.data as TransactionList;
    expect(listed.totals).toMatchObject({ expenses: '800000.5000', income: '0.0000', count: 3 });
  });

  it('moves through statuses as spending grows', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    const health = await categoryId(user.userId, 'health');
    const budget = await createBudget(api, {
      name: 'Health',
      period: 'month',
      categoryIds: [health],
      amount: '1000000',
      alertThreshold: 90,
    });
    const status = async () =>
      ((await api.get(`/api/budgets/${budget.id}`)).body.data as BudgetDetail).current;
    await spend(api, accountId, health, '500000', '2026-11-03');
    expect((await status()).status).toBe('on_track'); // 50% at 53% of the month
    await spend(api, accountId, health, '200000', '2026-11-04');
    expect((await status()).status).toBe('spending_fast'); // 70%
    await spend(api, accountId, health, '200000', '2026-11-05');
    expect((await status()).status).toBe('near_limit'); // 90%
    await spend(api, accountId, health, '100000.01', '2026-11-06');
    expect(await status()).toMatchObject({
      status: 'over',
      remaining: '-0.0100',
      dailyAllowance: null,
    });
  });

  it('keeps earlier limits when the limit changes, with history and navigation', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    const groceries = await categoryId(user.userId, 'groceries');
    const budget = await createBudget(api, {
      name: 'Groceries',
      period: 'month',
      startDate: '2026-09-15',
      categoryIds: [groceries],
      amount: '2000000',
    });
    expect(budget.startDate).toBe('2026-09-01');
    await spend(api, accountId, groceries, '2100000', '2026-09-20');
    await spend(api, accountId, groceries, '1500000', '2026-10-20');

    const patched = await api.patch(`/api/budgets/${budget.id}`, { amount: '2500000', version: 1 });
    expect(patched.status).toBe(200);
    expect(patched.body.data).toMatchObject({ version: 2, current: { limit: '2500000.0000' } });
    // Changing it again this month replaces the change rather than stacking.
    await api.patch(`/api/budgets/${budget.id}`, { amount: '2600000', version: 2 });

    const detail = (await api.get(`/api/budgets/${budget.id}`)).body.data as BudgetDetail;
    expect(detail.history.map((h) => [h.start, h.limit, h.spent, h.state, h.status])).toEqual([
      ['2026-11-01', '2600000.0000', '0.0000', 'current', 'on_track'],
      ['2026-10-01', '2000000.0000', '1500000.0000', 'past', 'on_track'],
      ['2026-09-01', '2000000.0000', '2100000.0000', 'past', 'over'],
    ]);
    expect(detail.limits).toEqual([
      { effectiveFrom: '2026-11-01', amount: '2600000.0000' },
      { effectiveFrom: '2026-09-01', amount: '2000000.0000' },
    ]);
    expect(detail.selected.start).toBe('2026-11-01');
    expect(detail.previous).toEqual({ start: '2026-10-01', end: '2026-10-31' });
    expect(detail.next).toBeNull();

    const october = (await api.get(`/api/budgets/${budget.id}?date=2026-10-10`)).body
      .data as BudgetDetail;
    expect(october.selected).toMatchObject({
      start: '2026-10-01',
      limit: '2000000.0000',
      state: 'past',
    });
    expect(october.next).toEqual({ start: '2026-11-01', end: '2026-11-30' });

    // Out-of-range dates are kept to the first and current periods.
    const early = (await api.get(`/api/budgets/${budget.id}?date=2025-01-01`)).body
      .data as BudgetDetail;
    expect(early.selected.start).toBe('2026-09-01');
    expect(early.previous).toBeNull();
    const late = (await api.get(`/api/budgets/${budget.id}?date=2027-06-01`)).body
      .data as BudgetDetail;
    expect(late.selected.start).toBe('2026-11-01');
    expect((await api.get(`/api/budgets/${budget.id}?date=not-a-date`)).status).toBe(400);
  });

  it('starts weekly budgets on the user’s week start and keeps that weekday', async () => {
    const { user, api } = await ctx.onboardedUser({ weekStartsOn: 0 });
    const eatingOut = await categoryId(user.userId, 'eating_out');
    const budget = await createBudget(api, {
      name: 'Coffee',
      period: 'week',
      categoryIds: [eatingOut],
      amount: '150000',
    });
    // Sunday start: the week of Monday 16 Nov began on Sunday 15 Nov.
    expect(budget).toMatchObject({
      startDate: '2026-11-15',
      current: { start: '2026-11-15', end: '2026-11-21', daysLeft: 6 },
    });
    // Changing the preference later doesn't move existing budgets.
    await api.patch('/api/me', { weekStartsOn: 1 });
    const after = (await api.get(`/api/budgets/${budget.id}`)).body.data as BudgetDetail;
    expect(after.current.start).toBe('2026-11-15');
  });

  it('supports one-off budgets with editable dates', async () => {
    const { user, api } = await ctx.onboardedUser();
    const travel = await categoryId(user.userId, 'travel');
    const trip = await createBudget(api, {
      name: 'Bali trip',
      period: 'custom',
      startDate: '2026-12-20',
      endDate: '2027-01-03',
      categoryIds: [travel],
      amount: '7500000',
    });
    expect(trip.current).toMatchObject({
      start: '2026-12-20',
      end: '2027-01-03',
      state: 'upcoming',
      daysTotal: 15,
    });

    const moved = await api.patch(`/api/budgets/${trip.id}`, {
      startDate: '2026-12-18',
      amount: '8000000',
      version: 1,
    });
    expect(moved.status).toBe(200);
    expect(moved.body.data.current).toMatchObject({ start: '2026-12-18', limit: '8000000.0000' });
    const detail = (await api.get(`/api/budgets/${trip.id}`)).body.data as BudgetDetail;
    expect(detail.limits).toEqual([{ effectiveFrom: '2026-12-18', amount: '8000000.0000' }]);
    expect(detail.previous).toBeNull();
    expect(detail.next).toBeNull();

    const backwards = await api.patch(`/api/budgets/${trip.id}`, {
      endDate: '2026-12-01',
      version: 2,
    });
    expect(backwards.status).toBe(400);
  });

  it('validates input and refuses unsuitable categories', async () => {
    const { user, api } = await ctx.onboardedUser();
    const other = await ctx.onboardedUser();
    const groceries = await categoryId(user.userId, 'groceries');
    const salary = await categoryId(user.userId, 'salary');
    const theirs = await categoryId(other.user.userId, 'groceries');
    const base = { name: 'Food', period: 'month', categoryIds: [groceries], amount: '1000000' };

    const cases: [Record<string, unknown>, string][] = [
      [{ ...base, amount: '0' }, 'amount'],
      [{ ...base, categoryIds: [] }, 'categoryIds'],
      [{ ...base, categoryIds: [groceries, groceries] }, 'categoryIds'],
      [{ ...base, name: '  ' }, 'name'],
      [{ ...base, period: 'custom' }, 'startDate'],
      [{ ...base, period: 'custom', startDate: '2026-12-10', endDate: '2026-12-01' }, 'endDate'],
      [{ ...base, endDate: '2026-12-01' }, 'endDate'],
      [{ ...base, alertThreshold: 40 }, 'alertThreshold'],
      [{ ...base, categoryIds: [salary] }, 'categoryIds'],
      [{ ...base, categoryIds: [theirs] }, 'categoryIds'],
    ];
    for (const [body, path] of cases) {
      const res = await api.post('/api/budgets', body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.details.map((d: { path: string }) => d.path)).toContain(path);
    }

    await createBudget(api, base);
    const duplicate = await api.post('/api/budgets', { ...base, name: 'food' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.details[0].path).toBe('name');

    const monthly = await createBudget(api, { ...base, name: 'Other' });
    const dates = await api.patch(`/api/budgets/${monthly.id}`, {
      startDate: '2026-12-01',
      version: 1,
    });
    expect(dates.status).toBe(400);

    // Archived categories can't be added, but stay on budgets that have them.
    const dining = await categoryId(user.userId, 'eating_out');
    await api.post(`/api/categories/${dining}/archive`, { version: 1 });
    const archived = await api.patch(`/api/budgets/${monthly.id}`, {
      categoryIds: [groceries, dining],
      version: 1,
    });
    expect(archived.status).toBe(400);
  });

  it('archives with versions, lists active ones, and deletes', async () => {
    const { user, api } = await ctx.onboardedUser();
    const groceries = await categoryId(user.userId, 'groceries');
    const budget = await createBudget(api, {
      name: 'Food',
      period: 'month',
      categoryIds: [groceries],
      amount: '1000000',
    });
    expect((await api.post(`/api/budgets/${budget.id}/archive`, { version: 9 })).status).toBe(409);
    const archived = await api.post(`/api/budgets/${budget.id}/archive`, { version: 1 });
    expect(archived.body.data.archivedAt).not.toBeNull();
    expect(((await api.get('/api/budgets')).body.data as BudgetList).budgets).toHaveLength(0);
    expect(
      ((await api.get('/api/budgets?includeArchived=true')).body.data as BudgetList).budgets,
    ).toHaveLength(1);
    expect((await api.post(`/api/budgets/${budget.id}/unarchive`, { version: 2 })).status).toBe(
      200,
    );

    // The category is in use, so it can't be deleted until the budget goes.
    const pets = (await api.post('/api/categories', { name: 'Pets', kind: 'expense' })).body.data
      .id as string;
    await api.patch(`/api/budgets/${budget.id}`, { categoryIds: [groceries, pets], version: 3 });
    const blocked = await api.delete(`/api/categories/${pets}`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.message).toContain('used by a budget');

    expect((await api.delete(`/api/budgets/${budget.id}`)).status).toBe(204);
    expect((await api.get(`/api/budgets/${budget.id}`)).status).toBe(404);
    expect((await api.delete(`/api/categories/${pets}`)).status).toBe(204);
  });

  it('keeps budgets private to their owner', async () => {
    const a = await ctx.onboardedUser();
    const b = await ctx.onboardedUser();
    const groceries = await categoryId(a.user.userId, 'groceries');
    await spend(a.api, a.accountId, groceries, '50000', '2026-11-10');
    const budget = await createBudget(a.api, {
      name: 'Food',
      period: 'month',
      categoryIds: [groceries],
      amount: '1000000',
    });

    expect((await b.api.get(`/api/budgets/${budget.id}`)).status).toBe(404);
    expect(
      (await b.api.patch(`/api/budgets/${budget.id}`, { name: 'Mine', version: 1 })).status,
    ).toBe(404);
    expect((await b.api.post(`/api/budgets/${budget.id}/archive`, { version: 1 })).status).toBe(
      404,
    );
    expect((await b.api.delete(`/api/budgets/${budget.id}`)).status).toBe(404);
    expect(((await b.api.get('/api/budgets')).body.data as BudgetList).budgets).toHaveLength(0);
    const leaked = (await b.api.get(`/api/transactions?budgetId=${budget.id}`)).body
      .data as TransactionList;
    expect(leaked.totals.count).toBe(0);
    expect((await b.api.get('/api/budgets/not-a-uuid')).status).toBe(404);
  });
});
