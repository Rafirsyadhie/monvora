import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, type CategoryDto } from '@monvora/shared';
import { createTestContext, type TestContext } from './context.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(() => ctx.close());

type Api = Awaited<ReturnType<TestContext['onboardedUser']>>['api'];

async function categories(api: Api, includeArchived = false): Promise<CategoryDto[]> {
  return (await api.get(`/api/categories${includeArchived ? '?includeArchived=true' : ''}`)).body
    .data.categories;
}

async function byKey(api: Api, key: string): Promise<CategoryDto> {
  return (await categories(api, true)).find((c) => c.systemKey === key)!;
}

async function addExpense(userId: string, accountId: string, categoryId: string, amount = '50000') {
  await ctx.testDb.client.query(
    `insert into app.transactions (user_id, type, account_id, amount, currency, category_id, occurred_on,
       base_currency, base_amount, fx_rate, fx_source, fx_rate_date)
     values ($1, 'expense', $2, $4, 'IDR', $3, '2026-11-10', 'IDR', $4, 1, 'identity', '2026-11-10')`,
    [userId, accountId, categoryId, amount],
  );
}

describe('categories', () => {
  it('starts with the default set, all unused', async () => {
    const { api } = await ctx.onboardedUser();
    const list = await categories(api);
    expect(list).toHaveLength(DEFAULT_CATEGORIES.length);
    expect(list.every((c) => c.transactionCount === 0 && c.parentId === null)).toBe(true);
    expect(list.filter((c) => c.kind === 'income').map((c) => c.name)).toContain('Salary');
  });

  it('creates subcategories one level deep, of the same kind', async () => {
    const { api } = await ctx.onboardedUser();
    const food = await byKey(api, 'groceries');
    const child = await api.post('/api/categories', {
      name: 'Fresh market',
      kind: 'expense',
      parentId: food.id,
    });
    expect(child.status).toBe(201);
    expect(child.body.data).toMatchObject({ parentId: food.id, kind: 'expense', systemKey: null });

    const wrongKind = await api.post('/api/categories', {
      name: 'Bonus',
      kind: 'income',
      parentId: food.id,
    });
    expect(wrongKind.status).toBe(400);
    expect(wrongKind.body.error.details[0].path).toBe('parentId');

    const grandchild = await api.post('/api/categories', {
      name: 'Veggies',
      kind: 'expense',
      parentId: child.body.data.id,
    });
    expect(grandchild.status).toBe(400);
  });

  it('keeps sibling names unique (any case) but allows the same name elsewhere', async () => {
    const { api } = await ctx.onboardedUser();
    expect((await api.post('/api/categories', { name: 'groceries', kind: 'expense' })).status).toBe(
      409,
    );
    const travel = await byKey(api, 'travel');
    const nested = await api.post('/api/categories', {
      name: 'Groceries',
      kind: 'expense',
      parentId: travel.id,
    });
    expect(nested.status).toBe(201);
    expect((await api.post('/api/categories', { name: 'Groceries', kind: 'income' })).status).toBe(
      201,
    );
  });

  it('renames and moves with optimistic locking', async () => {
    const { api } = await ctx.onboardedUser();
    const health = await byKey(api, 'health');
    const renamed = await api.patch(`/api/categories/${health.id}`, {
      version: health.version,
      name: 'Health & fitness',
    });
    expect(renamed.status).toBe(200);
    expect(
      (await api.patch(`/api/categories/${health.id}`, { version: health.version, name: 'Stale' }))
        .status,
    ).toBe(409);

    const shopping = await byKey(api, 'shopping');
    const moved = await api.patch(`/api/categories/${shopping.id}`, {
      version: shopping.version,
      parentId: health.id,
    });
    expect(moved.status).toBe(200);
    expect(moved.body.data.parentId).toBe(health.id);

    // A category with subcategories can't become a subcategory.
    const travel = await byKey(api, 'travel');
    const nowHealth = await byKey(api, 'health');
    const blocked = await api.patch(`/api/categories/${nowHealth.id}`, {
      version: nowHealth.version,
      parentId: travel.id,
    });
    expect(blocked.status).toBe(400);
  });

  it('archives with subcategories and keeps historical transactions linked', async () => {
    const { user, api, accountId } = await ctx.onboardedUser();
    const eating = await byKey(api, 'eating_out');
    const coffee = (
      await api.post('/api/categories', { name: 'Coffee', kind: 'expense', parentId: eating.id })
    ).body.data;
    await addExpense(user.userId, accountId, coffee.id, '38000');

    const archived = await api.post(`/api/categories/${eating.id}/archive`, {
      version: eating.version,
    });
    expect(archived.status).toBe(200);
    const active = await categories(api);
    expect(active.find((c) => c.id === eating.id)).toBeUndefined();
    expect(active.find((c) => c.id === coffee.id)).toBeUndefined();

    const all = await categories(api, true);
    const archivedCoffee = all.find((c) => c.id === coffee.id)!;
    expect(archivedCoffee.archivedAt).not.toBeNull();
    expect(archivedCoffee.transactionCount).toBe(1);

    const { rows } = await ctx.testDb.client.query<{ category_id: string }>(
      'select category_id from app.transactions where user_id = $1',
      [user.userId],
    );
    expect(rows[0]?.category_id).toBe(coffee.id);
    // The account balance is unaffected by archiving.
    expect((await api.get(`/api/accounts/${accountId}`)).body.data.balance).toBe('962000.0000');
  });

  it('restores a subcategory only after its parent', async () => {
    const { api } = await ctx.onboardedUser();
    const travel = await byKey(api, 'travel');
    const flights = (
      await api.post('/api/categories', { name: 'Flights', kind: 'expense', parentId: travel.id })
    ).body.data;
    await api.post(`/api/categories/${travel.id}/archive`, { version: travel.version });

    const archivedFlights = (await categories(api, true)).find((c) => c.id === flights.id)!;
    const early = await api.post(`/api/categories/${flights.id}/unarchive`, {
      version: archivedFlights.version,
    });
    expect(early.status).toBe(409);

    const archivedTravel = (await categories(api, true)).find((c) => c.id === travel.id)!;
    expect(
      (
        await api.post(`/api/categories/${travel.id}/unarchive`, {
          version: archivedTravel.version,
        })
      ).status,
    ).toBe(200);
    expect((await categories(api)).find((c) => c.id === flights.id)).toBeDefined();
  });

  it('moves transactions to another category of the same kind, then archives', async () => {
    const { user, api, accountId } = await ctx.onboardedUser();
    const fees = await byKey(api, 'fees');
    const other = await byKey(api, 'other_expense');
    const salary = await byKey(api, 'salary');
    await addExpense(user.userId, accountId, fees.id);
    await addExpense(user.userId, accountId, fees.id);

    const wrongKind = await api.post(`/api/categories/${fees.id}/reassign`, {
      toCategoryId: salary.id,
    });
    expect(wrongKind.status).toBe(400);

    const res = await api.post(`/api/categories/${fees.id}/reassign`, {
      toCategoryId: other.id,
      archive: true,
    });
    expect(res.status).toBe(200);
    expect(res.body.data.moved).toBe(2);
    expect(res.body.data.category.archivedAt).not.toBeNull();
    expect((await byKey(api, 'other_expense')).transactionCount).toBe(2);
    expect((await byKey(api, 'fees')).transactionCount).toBe(0);
  });

  it('deletes only unused categories without subcategories', async () => {
    const { user, api, accountId } = await ctx.onboardedUser();
    const pets = (await api.post('/api/categories', { name: 'Pets', kind: 'expense' })).body.data;
    expect((await api.delete(`/api/categories/${pets.id}`)).status).toBe(204);

    const groceries = await byKey(api, 'groceries');
    await addExpense(user.userId, accountId, groceries.id);
    expect((await api.delete(`/api/categories/${groceries.id}`)).status).toBe(409);

    const family = await byKey(api, 'family');
    await api.post('/api/categories', {
      name: 'School fees',
      kind: 'expense',
      parentId: family.id,
    });
    expect((await api.delete(`/api/categories/${family.id}`)).status).toBe(409);
  });

  it('keeps categories private and refuses cross-user targets', async () => {
    const a = await ctx.onboardedUser();
    const b = await ctx.onboardedUser();
    const aGroceries = await byKey(a.api, 'groceries');
    const bOther = await byKey(b.api, 'other_expense');
    const path = `/api/categories/${aGroceries.id}`;
    expect((await b.api.patch(path, { version: 1, name: 'Hijack' })).status).toBe(404);
    expect((await b.api.post(`${path}/archive`, { version: 1 })).status).toBe(404);
    expect((await b.api.delete(path)).status).toBe(404);
    // Moving your transactions into someone else's category is refused.
    const res = await b.api.post(`/api/categories/${bOther.id}/reassign`, {
      toCategoryId: aGroceries.id,
    });
    expect(res.status).toBe(400);
    // Nor can you nest under their category.
    expect(
      (await b.api.post('/api/categories', { name: 'X', kind: 'expense', parentId: aGroceries.id }))
        .status,
    ).toBe(400);
    expect((await byKey(a.api, 'groceries')).name).toBe('Groceries');
  });
});
