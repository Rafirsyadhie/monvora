import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { accountBalance, type LedgerEntry } from '@monvora/finance';
import type { AccountDto } from '@monvora/shared';
import { createTestContext, type TestContext } from './context.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(() => ctx.close());

async function categoryId(userId: string, key: string): Promise<string> {
  const { rows } = await ctx.testDb.client.query<{ id: string }>(
    'select id from app.transaction_categories where user_id = $1 and system_key = $2',
    [userId, key],
  );
  return rows[0]!.id;
}

/** Inserts ledger rows directly (the transactions API arrives later). */
async function insertEntries(userId: string, entries: LedgerEntry[]) {
  const salary = await categoryId(userId, 'salary');
  const groceries = await categoryId(userId, 'groceries');
  for (const e of entries) {
    await ctx.testDb.client.query(
      `insert into app.transactions
        (user_id, type, account_id, amount, currency, category_id, counter_account_id, counter_amount,
         counter_currency, occurred_on, base_currency, base_amount, fx_rate, fx_source, fx_rate_date)
       values ($1, $2, $3, $4, 'IDR', $5, $6, $7, $8, '2026-11-10', 'IDR', $4, 1, 'identity', '2026-11-10')`,
      [
        userId,
        e.type,
        e.accountId,
        e.amount,
        e.type === 'income' ? salary : e.type === 'expense' ? groceries : null,
        e.counterAccountId ?? null,
        e.counterAmount ?? null,
        e.type === 'transfer' ? 'IDR' : null,
      ],
    );
  }
}

describe('accounts', () => {
  it('lists the onboarding account with its balance and totals', async () => {
    const { api } = await ctx.onboardedUser();
    const res = await api.get('/api/accounts');
    expect(res.status).toBe(200);
    expect(res.body.data.accounts).toHaveLength(1);
    expect(res.body.data.accounts[0]).toMatchObject({
      name: 'BCA Payroll',
      kind: 'bank',
      class: 'asset',
      currency: 'IDR',
      balance: '1000000.0000',
      transactionCount: 0,
      version: 1,
    });
    expect(res.body.data.summary).toEqual({
      currency: 'IDR',
      assets: '1000000.0000',
      liabilities: '0.0000',
      net: '1000000.0000',
      unconvertedCount: 0,
      rateDate: null,
    });
    expect(res.body.data.accounts[0]).toMatchObject({ baseBalance: '1000000.0000', rate: null });
  });

  it('creates accounts in the base currency with sensible defaults', async () => {
    const { api } = await ctx.onboardedUser();
    const card = await api.post('/api/accounts', {
      name: 'BNI Credit Card',
      kind: 'credit_card',
      openingBalance: '-2750000',
      institution: 'BNI',
    });
    expect(card.status).toBe(201);
    expect(card.body.data).toMatchObject({
      class: 'liability',
      currency: 'IDR',
      balance: '-2750000.0000',
      institution: 'BNI',
      includeInNetWorth: true,
    });
    expect(card.body.data.openingDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const list = await api.get('/api/accounts');
    expect(list.body.data.summary).toEqual({
      currency: 'IDR',
      assets: '1000000.0000',
      liabilities: '-2750000.0000',
      net: '-1750000.0000',
      unconvertedCount: 0,
      rateDate: null,
    });
  });

  it('keeps an account’s currency fixed after creation', async () => {
    const { api } = await ctx.onboardedUser();
    const res = await api.post('/api/accounts', {
      name: 'Wise USD',
      kind: 'bank',
      currency: 'USD',
    });
    expect(res.status).toBe(201);
    expect(res.body.data.currency).toBe('USD');
    const change = await api.patch(`/api/accounts/${res.body.data.id}`, {
      currency: 'SGD',
      version: 1,
    });
    expect(change.status).toBe(400);
    expect(
      (await api.post('/api/accounts', { name: 'Odd', kind: 'bank', currency: 'XYZ' })).status,
    ).toBe(400);
  });

  it('rejects duplicate active names (any case) but allows reusing an archived name', async () => {
    const { api } = await ctx.onboardedUser();
    const dup = await api.post('/api/accounts', { name: 'bca payroll', kind: 'bank' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.details).toEqual([
      { path: 'name', message: 'You already have an account with this name.' },
    ]);

    const list = await api.get('/api/accounts');
    const original: AccountDto = list.body.data.accounts[0];
    const archived = await api.post(`/api/accounts/${original.id}/archive`, {
      version: original.version,
    });
    expect(archived.status).toBe(200);
    expect(archived.body.data.archivedAt).not.toBeNull();

    const reuse = await api.post('/api/accounts', { name: 'BCA Payroll', kind: 'bank' });
    expect(reuse.status).toBe(201);

    // Bringing the old one back would now clash.
    const unarchive = await api.post(`/api/accounts/${original.id}/unarchive`, {
      version: archived.body.data.version,
    });
    expect(unarchive.status).toBe(409);
  });

  it('hides archived accounts by default and excludes them from totals', async () => {
    const { api, accountId } = await ctx.onboardedUser();
    const current = await api.get(`/api/accounts/${accountId}`);
    await api.post(`/api/accounts/${accountId}/archive`, { version: current.body.data.version });
    const active = await api.get('/api/accounts');
    expect(active.body.data.accounts).toHaveLength(0);
    expect(active.body.data.summary.assets).toBe('0.0000');
    const all = await api.get('/api/accounts?includeArchived=true');
    expect(all.body.data.accounts).toHaveLength(1);
  });

  it('uses optimistic locking for edits', async () => {
    const { api, accountId } = await ctx.onboardedUser();
    const first = await api.patch(`/api/accounts/${accountId}`, { version: 1, name: 'BCA Main' });
    expect(first.status).toBe(200);
    expect(first.body.data).toMatchObject({ name: 'BCA Main', version: 2 });

    const stale = await api.patch(`/api/accounts/${accountId}`, { version: 1, name: 'BCA Old' });
    expect(stale.status).toBe(409);
    const after = await api.get(`/api/accounts/${accountId}`);
    expect(after.body.data.name).toBe('BCA Main');
  });

  it('recomputes the balance when the opening balance changes', async () => {
    const { api, accountId } = await ctx.onboardedUser();
    const res = await api.patch(`/api/accounts/${accountId}`, {
      version: 1,
      openingBalance: '2500000.50',
    });
    expect(res.body.data.balance).toBe('2500000.5000');
  });

  it('computes balances from income, expenses and transfers exactly like the reference rule', async () => {
    const { user, api, accountId: bank } = await ctx.onboardedUser();
    const wallet = (
      await api.post('/api/accounts', { name: 'GoPay', kind: 'e_wallet', openingBalance: '50000' })
    ).body.data.id as string;
    const card = (
      await api.post('/api/accounts', {
        name: 'Card',
        kind: 'credit_card',
        openingBalance: '-1000000',
      })
    ).body.data.id as string;

    const entries: LedgerEntry[] = [
      { type: 'income', accountId: bank, amount: '8500000' },
      { type: 'expense', accountId: bank, amount: '182000.10' },
      { type: 'expense', accountId: wallet, amount: '38000' },
      { type: 'expense', accountId: card, amount: '450000' },
      {
        type: 'transfer',
        accountId: bank,
        amount: '200000',
        counterAccountId: wallet,
        counterAmount: '200000',
      },
      {
        type: 'transfer',
        accountId: bank,
        amount: '300000',
        counterAccountId: card,
        counterAmount: '300000',
      },
    ];
    await insertEntries(user.userId, entries);

    const list = await api.get('/api/accounts');
    const byId = new Map<string, AccountDto>(
      list.body.data.accounts.map((a: AccountDto) => [a.id, a]),
    );
    for (const [id, opening] of [
      [bank, '1000000'],
      [wallet, '50000'],
      [card, '-1000000'],
    ] as const) {
      expect(byId.get(id)?.balance).toBe(accountBalance(id, opening, entries));
    }
    expect(list.body.data.summary.assets).toBe('9029999.9000');
    expect(list.body.data.summary.liabilities).toBe('-1150000.0000');
    expect(list.body.data.summary.net).toBe('7879999.9000');
    // Transfers only move money: net = opening net (50,000) + income − expenses.
    const net = Number(list.body.data.summary.assets) + Number(list.body.data.summary.liabilities);
    expect(net.toFixed(2)).toBe((50000 + 8500000 - 182000.1 - 38000 - 450000).toFixed(2));
    expect(byId.get(bank)?.transactionCount).toBe(4);
  });

  it('deletes only accounts without transactions', async () => {
    const { user, api, accountId } = await ctx.onboardedUser();
    const spare = (await api.post('/api/accounts', { name: 'Spare', kind: 'cash' })).body.data
      .id as string;
    expect((await api.delete(`/api/accounts/${spare}`)).status).toBe(204);
    expect((await api.get(`/api/accounts/${spare}`)).status).toBe(404);

    await insertEntries(user.userId, [{ type: 'income', accountId, amount: '1' }]);
    const blocked = await api.delete(`/api/accounts/${accountId}`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.message).toMatch(/Archive it instead/);
  });

  it('keeps every account private to its owner', async () => {
    const a = await ctx.onboardedUser();
    const b = await ctx.onboardedUser();
    const path = `/api/accounts/${a.accountId}`;
    expect((await b.api.get(path)).status).toBe(404);
    expect((await b.api.patch(path, { version: 1, name: 'Mine now' })).status).toBe(404);
    expect((await b.api.post(`${path}/archive`, { version: 1 })).status).toBe(404);
    expect((await b.api.delete(path)).status).toBe(404);
    const bList = await b.api.get('/api/accounts');
    expect(bList.body.data.accounts.map((x: AccountDto) => x.id)).not.toContain(a.accountId);
    expect((await a.api.get(path)).body.data.name).toBe('BCA Payroll');
  });

  it.each([
    ['empty name', { name: ' ', kind: 'cash' }],
    ['unknown kind', { name: 'X', kind: 'crypto' }],
    ['bad opening balance', { name: 'X', kind: 'cash', openingBalance: '1,000' }],
    ['bad date', { name: 'X', kind: 'cash', openingDate: '2026-13-01' }],
    ['unknown field', { name: 'X', kind: 'cash', balance: '5' }],
  ])('rejects %s', async (_label, body) => {
    const { api } = await ctx.onboardedUser();
    expect((await api.post('/api/accounts', body)).status).toBe(400);
  });

  it('treats malformed ids as not found', async () => {
    const { api } = await ctx.onboardedUser();
    expect((await api.get('/api/accounts/not-a-uuid')).status).toBe(404);
  });
});
