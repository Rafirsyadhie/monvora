import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type {
  AccountDto,
  AccountsSummary,
  ExchangeRateQuote,
  OverviewDto,
  TransactionDto,
  TransactionList,
} from '@monvora/shared';
import { createTestContext, type TestContext } from './context.js';

// The fake ECB source: 1 EUR = 20,000 IDR = 1.25 USD, so 1 USD = 16,000 IDR.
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

async function usdAccount(api: Api, name = 'Wise USD', openingBalance = '0') {
  const res = await api.post('/api/accounts', {
    name,
    kind: 'bank',
    currency: 'USD',
    openingBalance,
  });
  expect(res.status).toBe(201);
  return res.body.data as AccountDto;
}

async function create(api: Api, body: Record<string, unknown>): Promise<TransactionDto> {
  const res = await api.post('/api/transactions', body);
  if (res.status !== 201) throw new Error(`${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data;
}

describe('exchange rates', () => {
  it('quotes ECB rates, using the last publication on weekends, with its date', async () => {
    const { api } = await ctx.onboardedUser();
    const saturday = await api.get('/api/exchange-rates/quote?from=USD&to=IDR&date=2026-11-14');
    expect(saturday.status).toBe(200);
    expect(saturday.body.data as ExchangeRateQuote).toEqual({
      from: 'USD',
      to: 'IDR',
      rate: '16000.0000000000',
      requestedDate: '2026-11-14',
      effectiveDate: '2026-11-13',
      source: 'ecb',
    });
    const same = await api.get('/api/exchange-rates/quote?from=IDR&to=IDR&date=2026-11-14');
    expect(same.body.data).toMatchObject({ rate: '1.0000000000', source: 'identity' });
    expect((await api.get('/api/exchange-rates/quote?from=USD&to=XYZ')).status).toBe(400);
    expect(
      (
        await ctx
          .as({ userId: 'x', email: '', token: 'bad' })
          .get('/api/exchange-rates/quote?from=USD&to=IDR')
      ).status,
    ).toBe(401);
  });

  it('caches: a past day is fetched once, ever; today at most hourly', async () => {
    const { api } = await ctx.onboardedUser();
    const calls = () => ctx.rates.calls.length;
    await api.get('/api/exchange-rates/quote?from=USD&to=IDR&date=2026-11-10');
    const afterFirst = calls();
    // Same day, other pairs: all currencies came in the first request.
    await api.get('/api/exchange-rates/quote?from=SGD&to=IDR&date=2026-11-10');
    await api.get('/api/exchange-rates/quote?from=JPY&to=USD&date=2026-11-10');
    expect(calls()).toBe(afterFirst);

    await api.get('/api/exchange-rates/quote?from=USD&to=IDR&date=2026-11-16');
    const afterToday = calls();
    await api.get('/api/exchange-rates/quote?from=USD&to=IDR');
    expect(calls()).toBe(afterToday);
    // A date in the future is today's rate.
    const future = await api.get('/api/exchange-rates/quote?from=USD&to=IDR&date=2026-12-25');
    expect(future.body.data).toMatchObject({ effectiveDate: '2026-11-16' });
    expect(calls()).toBe(afterToday);
  });

  it('says so when no rate can be obtained, instead of guessing', async () => {
    const { api } = await ctx.onboardedUser();
    ctx.rates.failing = true;
    try {
      const res = await api.get('/api/exchange-rates/quote?from=USD&to=IDR&date=2026-11-03');
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
    } finally {
      ctx.rates.failing = false;
    }
  });
});

describe('multi-currency transactions', () => {
  it('converts at the ECB rate of the transaction date and records it', async () => {
    const { user, api } = await ctx.onboardedUser();
    const wise = await usdAccount(api);
    const income = await create(api, {
      type: 'income',
      accountId: wise.id,
      categoryId: await categoryId(user.userId, 'freelance'),
      amount: '100',
      occurredOn: '2026-11-13',
    });
    expect(income).toMatchObject({
      amount: '100.0000',
      currency: 'USD',
      baseCurrency: 'IDR',
      baseAmount: '1600000.0000',
      fxRate: '16000.0000000000',
      fxRateDate: '2026-11-13',
      fxSource: 'ecb',
      account: { id: wise.id, currency: 'USD' },
    });
    // Sunday uses Friday's publication, and says so.
    const sunday = await create(api, {
      type: 'expense',
      accountId: wise.id,
      categoryId: await categoryId(user.userId, 'subscriptions'),
      amount: '12.99',
      occurredOn: '2026-11-15',
    });
    expect(sunday).toMatchObject({ baseAmount: '207840.0000', fxRateDate: '2026-11-13' });

    const list = (await api.get('/api/transactions?from=2026-11-01&to=2026-11-30')).body
      .data as TransactionList;
    expect(list.totals).toMatchObject({
      income: '1600000.0000',
      expenses: '207840.0000',
      unconvertedCount: 0,
    });
  });

  it('records the transaction without a conversion when rates are down, then fills it in', async () => {
    const a = await ctx.onboardedUser();
    const b = await ctx.onboardedUser();
    const wiseA = await usdAccount(a.api);
    const wiseB = await usdAccount(b.api);
    ctx.rates.failing = true;
    let tA: TransactionDto;
    try {
      tA = await create(a.api, {
        type: 'expense',
        accountId: wiseA.id,
        categoryId: await categoryId(a.user.userId, 'travel'),
        amount: '40',
        occurredOn: '2026-11-04',
      });
      await create(b.api, {
        type: 'expense',
        accountId: wiseB.id,
        categoryId: await categoryId(b.user.userId, 'travel'),
        amount: '5',
        occurredOn: '2026-11-04',
      });
    } finally {
      ctx.rates.failing = false;
    }
    expect(tA).toMatchObject({ baseAmount: null, fxRate: null, fxRateDate: null, fxSource: null });
    const before = (await a.api.get('/api/transactions?from=2026-11-01&to=2026-11-30')).body
      .data as TransactionList;
    expect(before.totals).toMatchObject({ expenses: '0.0000', unconvertedCount: 1 });
    const overview = (await a.api.get('/api/overview')).body.data as OverviewDto;
    expect(overview.statement.unconvertedCount).toBe(1);

    const fixed = await a.api.post('/api/transactions/convert-missing');
    expect(fixed.body.data).toEqual({ converted: 1, remaining: 0 });
    const after = (await a.api.get(`/api/transactions/${tA.id}`)).body.data as TransactionDto;
    expect(after).toMatchObject({
      baseAmount: '640000.0000',
      fxRateDate: '2026-11-04',
      fxSource: 'ecb',
      version: 2,
    });
    // Only the caller's own transactions are touched.
    const bList = (await b.api.get('/api/transactions')).body.data as TransactionList;
    expect(bList.totals.unconvertedCount).toBe(1);
  });

  it('moves money across currencies with the amount that actually arrived', async () => {
    const { accountId, api } = await ctx.onboardedUser();
    const wise = await usdAccount(api);
    const missing = await api.post('/api/transactions', {
      type: 'transfer',
      accountId,
      counterAccountId: wise.id,
      amount: '1000000',
      occurredOn: '2026-11-13',
    });
    expect(missing.status).toBe(400);
    expect(missing.body.error.details).toEqual([
      { path: 'counterAmount', message: 'Enter the amount received in USD.' },
    ]);
    const sent = await create(api, {
      type: 'transfer',
      accountId,
      counterAccountId: wise.id,
      amount: '1000000',
      counterAmount: '61.75',
      occurredOn: '2026-11-13',
    });
    expect(sent).toMatchObject({
      amount: '1000000.0000',
      currency: 'IDR',
      counterAmount: '61.7500',
      counterCurrency: 'USD',
      counterAccount: { id: wise.id, currency: 'USD' },
      fxSource: 'identity',
    });
    // Within one currency, what arrives is what was sent.
    const bca2 = (await api.post('/api/accounts', { name: 'Jago', kind: 'bank' })).body.data;
    const local = await create(api, {
      type: 'transfer',
      accountId,
      counterAccountId: bca2.id,
      amount: '50000',
      counterAmount: '1',
      occurredOn: '2026-11-13',
    });
    expect(local.counterAmount).toBe('50000.0000');

    const { accounts } = (await api.get('/api/accounts')).body.data as { accounts: AccountDto[] };
    const byName = (n: string) => accounts.find((a) => a.name === n)!;
    expect(byName('Wise USD').balance).toBe('61.7500');
    expect(byName('BCA Payroll').balance).toBe('-50000.0000');
  });

  it('shows balances in the base currency and builds net worth from them', async () => {
    const { user, api } = await ctx.onboardedUser();
    const wise = await usdAccount(api, 'Wise USD', '50');
    await usdAccount(api, 'Old USD', '0').then((a) =>
      api.post(`/api/accounts/${a.id}/archive`, { version: 1 }),
    );
    await create(api, {
      type: 'expense',
      accountId: wise.id,
      categoryId: await categoryId(user.userId, 'shopping'),
      amount: '20',
      occurredOn: '2026-11-13',
    });
    const res = (await api.get('/api/accounts')).body.data as {
      accounts: AccountDto[];
      summary: AccountsSummary;
    };
    const usd = res.accounts.find((a) => a.id === wise.id)!;
    // The balance is a current value, so it uses today's rate.
    expect(usd).toMatchObject({
      balance: '30.0000',
      baseBalance: '480000.0000',
      rate: { rate: '16000.0000000000', effectiveDate: '2026-11-16' },
    });
    expect(res.summary).toEqual({
      currency: 'IDR',
      assets: '1480000.0000',
      liabilities: '0.0000',
      net: '1480000.0000',
      unconvertedCount: 0,
      rateDate: '2026-11-16',
    });
    const overview = (await api.get('/api/overview')).body.data as OverviewDto;
    expect(overview.accounts.summary.net).toBe('1480000.0000');
  });

  it('leaves accounts out of totals when no rate is available, and counts them', async () => {
    // A new day with no cached rate, and the source is down. (The user signs in
    // on that day, so their token is valid.)
    vi.setSystemTime(new Date('2026-11-18T05:00:00Z'));
    const { api } = await ctx.onboardedUser();
    ctx.rates.failing = true;
    try {
      const created = await usdAccount(api, 'Wise USD', '50');
      expect(created.baseBalance).toBeNull();
      const res = (await api.get('/api/accounts')).body.data as {
        accounts: AccountDto[];
        summary: AccountsSummary;
      };
      expect(res.accounts.find((a) => a.currency === 'USD')).toMatchObject({
        baseBalance: null,
        rate: null,
      });
      expect(res.summary).toMatchObject({ assets: '1000000.0000', unconvertedCount: 1 });
    } finally {
      ctx.rates.failing = false;
      vi.setSystemTime(new Date('2026-11-16T05:00:00Z'));
    }
  });

  it('keeps the recorded rate on edits; only a new date gets a new rate', async () => {
    const { user, api } = await ctx.onboardedUser();
    const wise = await usdAccount(api);
    const groceries = await categoryId(user.userId, 'groceries');
    const t = await create(api, {
      type: 'expense',
      accountId: wise.id,
      categoryId: groceries,
      amount: '10',
      occurredOn: '2026-11-12',
    });
    expect(t.fxRate).toBe('16000.0000000000');

    // The rupiah weakens in later publications (1 USD = 17,600 IDR from 6 Nov
    // in the fake source). Rates already stored are never rewritten.
    ctx.rates.setRates('2026-11-06', { IDR: '22000' });
    const edited = await api.put(`/api/transactions/${t.id}`, {
      type: 'expense',
      accountId: wise.id,
      categoryId: groceries,
      amount: '12',
      description: 'Market',
      occurredOn: '2026-11-12',
      version: 1,
    });
    expect(edited.body.data).toMatchObject({
      fxRate: '16000.0000000000',
      baseAmount: '192000.0000',
      fxRateDate: '2026-11-12',
    });
    const moved = await api.put(`/api/transactions/${t.id}`, {
      type: 'expense',
      accountId: wise.id,
      categoryId: groceries,
      amount: '12',
      occurredOn: '2026-11-09',
      version: 2,
    });
    expect(moved.body.data).toMatchObject({
      fxRate: '17600.0000000000',
      baseAmount: '211200.0000',
      fxRateDate: '2026-11-09',
    });
  });
});
