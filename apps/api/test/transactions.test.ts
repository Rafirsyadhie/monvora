import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { accountBalance, periodTotals, type LedgerEntry } from '@monvora/finance';
import type { TransactionDto, TransactionList } from '@monvora/shared';
import { createTestContext, type TestContext } from './context.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(() => ctx.close());

type Api = ReturnType<TestContext['as']>;

async function categoryId(userId: string, key: string): Promise<string> {
  const { rows } = await ctx.testDb.client.query<{ id: string }>(
    'select id from app.transaction_categories where user_id = $1 and system_key = $2',
    [userId, key],
  );
  return rows[0]!.id;
}

async function addAccount(api: Api, body: Record<string, unknown> = {}) {
  const res = await api.post('/api/accounts', {
    name: 'Cash wallet',
    kind: 'cash',
    openingBalance: '0',
    ...body,
  });
  expect(res.status).toBe(201);
  return res.body.data.id as string;
}

async function create(api: Api, body: Record<string, unknown>): Promise<TransactionDto> {
  const res = await api.post('/api/transactions', body);
  if (res.status !== 201)
    throw new Error(`Create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data;
}

async function list(api: Api, query = ''): Promise<TransactionList> {
  const res = await api.get(`/api/transactions${query}`);
  expect(res.status).toBe(200);
  return res.body.data;
}

/** Walks every page of a listing. */
async function listAll(api: Api, query: string) {
  const seen: TransactionDto[] = [];
  let cursor: string | null = null;
  let pages = 0;
  do {
    const sep = query ? '&' : '?';
    const page: TransactionList = await list(
      api,
      `${query}${cursor ? `${sep}cursor=${cursor}` : ''}`,
    );
    seen.push(...page.transactions);
    cursor = page.nextCursor;
    pages += 1;
  } while (cursor && pages < 50);
  return { seen, pages };
}

describe('transactions', () => {
  it('records income, expenses and transfers with an identity conversion', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    const salary = await categoryId(user.userId, 'salary');
    const groceries = await categoryId(user.userId, 'groceries');
    const wallet = await addAccount(api);

    const income = await create(api, {
      type: 'income',
      accountId,
      categoryId: salary,
      amount: '8500000',
      occurredOn: '2026-11-01',
      description: 'November salary',
    });
    expect(income).toMatchObject({
      type: 'income',
      amount: '8500000.0000',
      currency: 'IDR',
      baseCurrency: 'IDR',
      baseAmount: '8500000.0000',
      account: { id: accountId, name: 'BCA Payroll', kind: 'bank' },
      counterAccount: null,
      category: { id: salary, name: 'Salary', parentName: null, archived: false },
      description: 'November salary',
      notes: null,
      version: 1,
    });

    const expense = await create(api, {
      type: 'expense',
      accountId,
      categoryId: groceries,
      amount: '125000.50',
      occurredOn: '2026-11-02',
      notes: 'Weekly shop',
    });
    expect(expense).toMatchObject({
      type: 'expense',
      amount: '125000.5000',
      description: '',
      notes: 'Weekly shop',
    });

    const transfer = await create(api, {
      type: 'transfer',
      accountId,
      counterAccountId: wallet,
      amount: '500000',
      occurredOn: '2026-11-03',
    });
    expect(transfer).toMatchObject({
      type: 'transfer',
      category: null,
      counterAccount: { id: wallet, name: 'Cash wallet', kind: 'cash' },
      counterAmount: '500000.0000',
    });

    const { rows } = await ctx.testDb.client.query(
      'select fx_rate, fx_source, fx_rate_date::text from app.transactions where id = $1',
      [income.id],
    );
    expect(rows[0]).toEqual({
      fx_rate: '1.0000000000',
      fx_source: 'identity',
      fx_rate_date: '2026-11-01',
    });
  });

  it('keeps balances and totals equal to the reference calculations', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    const salary = await categoryId(user.userId, 'salary');
    const groceries = await categoryId(user.userId, 'groceries');
    const card = await addAccount(api, {
      name: 'Visa card',
      kind: 'credit_card',
      openingBalance: '-250000',
    });
    const wallet = await addAccount(api);

    const entries: (LedgerEntry & { categoryId?: string; occurredOn: string })[] = [
      {
        type: 'income',
        accountId,
        categoryId: salary,
        amount: '8500000',
        occurredOn: '2026-11-01',
      },
      {
        type: 'expense',
        accountId,
        categoryId: groceries,
        amount: '125000.5',
        occurredOn: '2026-11-02',
      },
      {
        type: 'expense',
        accountId: card,
        categoryId: groceries,
        amount: '320000',
        occurredOn: '2026-11-02',
      },
      {
        type: 'transfer',
        accountId,
        counterAccountId: wallet,
        amount: '500000',
        occurredOn: '2026-11-03',
      },
      // Paying the card down is a transfer: neither income nor spending.
      {
        type: 'transfer',
        accountId,
        counterAccountId: card,
        amount: '570000',
        occurredOn: '2026-11-04',
      },
      {
        type: 'expense',
        accountId: wallet,
        categoryId: groceries,
        amount: '45000.25',
        occurredOn: '2026-11-04',
      },
    ];
    for (const e of entries) {
      const { counterAmount: _c, ...body } = e;
      await create(api, body);
    }
    const withCounter = entries.map((e) =>
      e.type === 'transfer' ? { ...e, counterAmount: e.amount } : e,
    );

    const accounts = (await api.get('/api/accounts')).body.data.accounts as {
      id: string;
      balance: string;
    }[];
    const balanceOf = (id: string) => accounts.find((a) => a.id === id)!.balance;
    expect(balanceOf(accountId)).toBe(accountBalance(accountId, '1000000', withCounter));
    expect(balanceOf(card)).toBe(accountBalance(card, '-250000', withCounter));
    expect(balanceOf(wallet)).toBe(accountBalance(wallet, '0', withCounter));
    expect(balanceOf(card)).toBe('0.0000');

    const page = await list(api);
    const expected = periodTotals(entries.map((e) => ({ type: e.type, baseAmount: e.amount })));
    expect(page.totals).toEqual({
      currency: 'IDR',
      income: expected.income,
      expenses: expected.expenses,
      net: expected.net,
      count: 6,
      transferCount: 2,
      unconvertedCount: 0,
    });
    expect(page.totals.expenses).toBe('490000.7500');

    // Day nets: transfers never count, so a transfer-only day has no entry.
    expect(page.dayNets).toEqual({
      '2026-11-01': '8500000.0000',
      '2026-11-02': '-445000.5000',
      '2026-11-04': '-45000.2500',
    });
  });

  it('refuses invalid amounts, kinds, and references', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    const salary = await categoryId(user.userId, 'salary');
    const groceries = await categoryId(user.userId, 'groceries');
    const base = { type: 'expense', accountId, categoryId: groceries, occurredOn: '2026-11-05' };

    for (const amount of ['0', '-10', '1.23456', 'abc', '']) {
      const res = await api.post('/api/transactions', { ...base, amount });
      expect(res.status, amount).toBe(400);
    }
    const kind = await api.post('/api/transactions', {
      ...base,
      categoryId: salary,
      amount: '1000',
    });
    expect(kind.status).toBe(400);
    expect(kind.body.error.details).toEqual([
      { path: 'categoryId', message: 'Choose an expense category.' },
    ]);

    const self = await api.post('/api/transactions', {
      type: 'transfer',
      accountId,
      counterAccountId: accountId,
      amount: '1000',
      occurredOn: '2026-11-05',
    });
    expect(self.status).toBe(400);
    expect(self.body.error.details[0].path).toBe('counterAccountId');

    const missing = await api.post('/api/transactions', {
      ...base,
      amount: '1000',
      accountId: '00000000-0000-4000-8000-000000000000',
    });
    expect(missing.status).toBe(400);
    expect(missing.body.error.details[0].path).toBe('accountId');

    const extra = await api.post('/api/transactions', {
      ...base,
      amount: '1000',
      userId: user.userId,
    });
    expect(extra.status).toBe(400);

    const transferWithCategory = await api.post('/api/transactions', {
      type: 'transfer',
      accountId,
      counterAccountId: accountId,
      categoryId: groceries,
      amount: '1000',
      occurredOn: '2026-11-05',
    });
    expect(transferWithCategory.status).toBe(400);

    const badDate = await api.post('/api/transactions', {
      ...base,
      amount: '1000',
      occurredOn: '2026-02-30',
    });
    expect(badDate.status).toBe(400);
  });

  it('blocks new activity on archived accounts and categories, but allows editing old rows', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    const groceries = await categoryId(user.userId, 'groceries');
    const dining = await categoryId(user.userId, 'eating_out');
    const wallet = await addAccount(api);

    const old = await create(api, {
      type: 'expense',
      accountId: wallet,
      categoryId: groceries,
      amount: '20000',
      occurredOn: '2026-10-01',
    });
    expect((await api.post(`/api/accounts/${wallet}/archive`, { version: 1 })).status).toBe(200);
    expect((await api.post(`/api/categories/${groceries}/archive`, { version: 1 })).status).toBe(
      200,
    );

    const onArchived = await api.post('/api/transactions', {
      type: 'expense',
      accountId: wallet,
      categoryId: dining,
      amount: '1000',
      occurredOn: '2026-11-05',
    });
    expect(onArchived.status).toBe(400);
    expect(onArchived.body.error.details[0].path).toBe('accountId');

    const toArchivedCategory = await api.post('/api/transactions', {
      type: 'expense',
      accountId,
      categoryId: groceries,
      amount: '1000',
      occurredOn: '2026-11-05',
    });
    expect(toArchivedCategory.status).toBe(400);
    expect(toArchivedCategory.body.error.details[0].path).toBe('categoryId');

    // History keeps the archived category, flagged.
    const fetched = (await api.get(`/api/transactions/${old.id}`)).body.data as TransactionDto;
    expect(fetched.category).toEqual({
      id: groceries,
      name: 'Groceries',
      parentName: null,
      archived: true,
    });

    // Fixing the amount on the old row keeps its archived references.
    const edited = await api.put(`/api/transactions/${old.id}`, {
      type: 'expense',
      accountId: wallet,
      categoryId: groceries,
      amount: '21000',
      occurredOn: '2026-10-01',
      version: 1,
    });
    expect(edited.status).toBe(200);
    expect(edited.body.data).toMatchObject({ amount: '21000.0000', version: 2 });

    // Moving a row onto an archived account is refused.
    const fresh = await create(api, {
      type: 'expense',
      accountId,
      categoryId: dining,
      amount: '5000',
      occurredOn: '2026-11-05',
    });
    const move = await api.put(`/api/transactions/${fresh.id}`, {
      type: 'expense',
      accountId: wallet,
      categoryId: dining,
      amount: '5000',
      occurredOn: '2026-11-05',
      version: 1,
    });
    expect(move.status).toBe(400);
  });

  it('edits with optimistic locking, including a change of type', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    const groceries = await categoryId(user.userId, 'groceries');
    const wallet = await addAccount(api);
    const t = await create(api, {
      type: 'expense',
      accountId,
      categoryId: groceries,
      amount: '300000',
      occurredOn: '2026-11-06',
    });

    const toTransfer = await api.put(`/api/transactions/${t.id}`, {
      type: 'transfer',
      accountId,
      counterAccountId: wallet,
      amount: '300000',
      occurredOn: '2026-11-06',
      description: 'Cash withdrawal',
      version: 1,
    });
    expect(toTransfer.status).toBe(200);
    expect(toTransfer.body.data).toMatchObject({
      type: 'transfer',
      category: null,
      counterAccount: { id: wallet },
      counterAmount: '300000.0000',
      description: 'Cash withdrawal',
      version: 2,
    });

    const stale = await api.put(`/api/transactions/${t.id}`, {
      type: 'transfer',
      accountId,
      counterAccountId: wallet,
      amount: '1',
      occurredOn: '2026-11-06',
      version: 1,
    });
    expect(stale.status).toBe(409);

    const back = await api.put(`/api/transactions/${t.id}`, {
      type: 'expense',
      accountId,
      categoryId: groceries,
      amount: '300000',
      occurredOn: '2026-11-06',
      version: 2,
    });
    expect(back.status).toBe(200);
    expect(back.body.data).toMatchObject({ counterAccount: null, counterAmount: null, version: 3 });
    const { rows } = await ctx.testDb.client.query(
      'select counter_account_id, counter_amount, counter_currency from app.transactions where id = $1',
      [t.id],
    );
    expect(rows[0]).toEqual({
      counter_account_id: null,
      counter_amount: null,
      counter_currency: null,
    });
  });

  it('deletes with the current version only', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    const groceries = await categoryId(user.userId, 'groceries');
    const t = await create(api, {
      type: 'expense',
      accountId,
      categoryId: groceries,
      amount: '1000',
      occurredOn: '2026-11-06',
    });
    expect((await api.delete(`/api/transactions/${t.id}?version=9`)).status).toBe(409);
    expect((await api.delete(`/api/transactions/${t.id}`)).status).toBe(400);
    expect((await api.delete(`/api/transactions/${t.id}?version=1`)).status).toBe(204);
    expect((await api.get(`/api/transactions/${t.id}`)).status).toBe(404);
    expect((await api.delete(`/api/transactions/${t.id}?version=1`)).status).toBe(404);
  });

  it('filters by type, account (either side), category with subcategories, dates and text', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    const salary = await categoryId(user.userId, 'salary');
    const groceries = await categoryId(user.userId, 'groceries');
    const dining = await categoryId(user.userId, 'eating_out');
    const sub = await api.post('/api/categories', {
      name: 'Fresh market',
      kind: 'expense',
      parentId: groceries,
    });
    const fresh = sub.body.data.id as string;
    const wallet = await addAccount(api);

    await create(api, {
      type: 'income',
      accountId,
      categoryId: salary,
      amount: '100',
      occurredOn: '2026-10-31',
    });
    await create(api, {
      type: 'expense',
      accountId,
      categoryId: groceries,
      amount: '10',
      occurredOn: '2026-11-01',
      description: 'Supermarket 100% organic',
    });
    await create(api, {
      type: 'expense',
      accountId: wallet,
      categoryId: fresh,
      amount: '20',
      occurredOn: '2026-11-02',
      description: 'Pasar pagi',
      notes: 'tomatoes_and_chili',
    });
    await create(api, {
      type: 'expense',
      accountId,
      categoryId: dining,
      amount: '30',
      occurredOn: '2026-11-03',
    });
    await create(api, {
      type: 'transfer',
      accountId,
      counterAccountId: wallet,
      amount: '40',
      occurredOn: '2026-11-04',
    });

    const amounts = (l: TransactionList) =>
      l.transactions.map((t) => t.amount.replace('.0000', '')).sort();
    expect(amounts(await list(api, '?type=expense'))).toEqual(['10', '20', '30']);
    expect(amounts(await list(api, `?accountId=${wallet}`))).toEqual(['20', '40']);
    expect(amounts(await list(api, `?categoryId=${groceries}`))).toEqual(['10', '20']);
    expect(amounts(await list(api, `?categoryId=${fresh}`))).toEqual(['20']);
    expect(amounts(await list(api, '?from=2026-11-01&to=2026-11-02'))).toEqual(['10', '20']);
    expect(amounts(await list(api, '?q=PASAR'))).toEqual(['20']);
    expect(amounts(await list(api, '?q=chili'))).toEqual(['20']);
    // Wildcards in the search text match literally.
    expect(amounts(await list(api, `?q=${encodeURIComponent('100%')}`))).toEqual(['10']);
    expect(amounts(await list(api, '?q=_'))).toEqual(['20']);
    expect(amounts(await list(api, `?q=${encodeURIComponent('%')}`))).toEqual(['10']);

    // Totals follow the filters.
    const walletTotals = (await list(api, `?accountId=${wallet}`)).totals;
    expect(walletTotals).toMatchObject({
      income: '0.0000',
      expenses: '20.0000',
      count: 2,
      transferCount: 1,
    });

    expect((await api.get('/api/transactions?from=2026-11-05&to=2026-11-01')).status).toBe(400);
    expect((await api.get('/api/transactions?type=refund')).status).toBe(400);
    expect((await api.get('/api/transactions?limit=500')).status).toBe(400);
  });

  it('pages with stable cursors in every sort order', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    const groceries = await categoryId(user.userId, 'groceries');
    // 23 rows over 4 days with repeated amounts, so ties need the tiebreakers.
    for (let i = 0; i < 23; i += 1) {
      await create(api, {
        type: 'expense',
        accountId,
        categoryId: groceries,
        amount: String(1000 * ((i % 5) + 1)),
        occurredOn: `2026-11-0${(i % 4) + 1}`,
      });
    }
    const all = (await list(api, '?limit=100')).transactions;
    expect(all).toHaveLength(23);

    for (const sort of ['date_desc', 'date_asc', 'amount_desc', 'amount_asc']) {
      const { seen, pages } = await listAll(api, `?limit=5&sort=${sort}`);
      expect(pages, sort).toBe(5);
      expect(new Set(seen.map((t) => t.id)).size, sort).toBe(23);
      const keys = seen.map((t) => (sort.startsWith('date') ? t.occurredOn : Number(t.amount)));
      const sorted = [...keys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      expect(keys, sort).toEqual(sort.endsWith('desc') ? sorted.reverse() : sorted);
    }

    // Each page reports nets for its own dates, over every row on that date.
    const first = await list(api, '?limit=3');
    expect(Object.keys(first.dayNets)).toEqual(['2026-11-04']);
    const nov4 = all
      .filter((t) => t.occurredOn === '2026-11-04')
      .reduce((s, t) => s + Number(t.amount), 0);
    expect(Number(first.dayNets['2026-11-04'])).toBe(-nov4);

    expect((await api.get('/api/transactions?cursor=not-a-cursor')).status).toBe(400);
    const forged = Buffer.from(JSON.stringify({ v: "x'; drop table", i: 'nope' })).toString(
      'base64url',
    );
    expect((await api.get(`/api/transactions?cursor=${forged}`)).status).toBe(400);
  });

  it('keeps transactions private to their owner', async () => {
    const a = await ctx.onboardedUser();
    const b = await ctx.onboardedUser();
    const groceriesA = await categoryId(a.user.userId, 'groceries');
    const groceriesB = await categoryId(b.user.userId, 'groceries');
    const t = await create(a.api, {
      type: 'expense',
      accountId: a.accountId,
      categoryId: groceriesA,
      amount: '1000',
      occurredOn: '2026-11-06',
    });

    expect((await b.api.get(`/api/transactions/${t.id}`)).status).toBe(404);
    expect((await list(b.api)).transactions).toHaveLength(0);
    expect((await list(b.api, `?accountId=${a.accountId}`)).totals.count).toBe(0);
    const put = await b.api.put(`/api/transactions/${t.id}`, {
      type: 'expense',
      accountId: b.accountId,
      categoryId: groceriesB,
      amount: '1',
      occurredOn: '2026-11-06',
      version: 1,
    });
    expect(put.status).toBe(404);
    expect((await b.api.delete(`/api/transactions/${t.id}?version=1`)).status).toBe(404);

    // B can't book onto A's account or category.
    const onA = await b.api.post('/api/transactions', {
      type: 'expense',
      accountId: a.accountId,
      categoryId: groceriesB,
      amount: '1',
      occurredOn: '2026-11-06',
    });
    expect(onA.status).toBe(400);
    const catA = await b.api.post('/api/transactions', {
      type: 'expense',
      accountId: b.accountId,
      categoryId: groceriesA,
      amount: '1',
      occurredOn: '2026-11-06',
    });
    expect(catA.status).toBe(400);
    const toA = await b.api.post('/api/transactions', {
      type: 'transfer',
      accountId: b.accountId,
      counterAccountId: a.accountId,
      amount: '1',
      occurredOn: '2026-11-06',
    });
    expect(toA.status).toBe(400);

    expect((await a.api.get(`/api/transactions/${t.id}`)).status).toBe(200);
    expect((await a.api.get('/api/transactions/not-a-uuid')).status).toBe(404);
  });

  it('refuses deleting an account or category that has transactions', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    const dining = await categoryId(user.userId, 'eating_out');
    await create(api, {
      type: 'expense',
      accountId,
      categoryId: dining,
      amount: '1000',
      occurredOn: '2026-11-06',
    });
    expect((await api.delete(`/api/accounts/${accountId}`)).status).toBe(409);
    expect((await api.delete(`/api/categories/${dining}`)).status).toBe(409);
  });
});
