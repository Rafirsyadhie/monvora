import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type {
  OccurrenceDto,
  RecurringDetail,
  RecurringList,
  RecurringRunResult,
  TransactionDto,
  TransactionList,
} from '@monvora/shared';
import { createApp } from '../src/create-app.js';
import { silentLogger } from '../src/http/logger.js';
import { createTestContext, type TestContext, type TestUser } from './context.js';

const MONDAY = new Date('2026-11-16T05:00:00Z'); // noon in Jakarta
let ctx: TestContext;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(MONDAY);
  ctx = await createTestContext();
});
afterEach(() => vi.setSystemTime(MONDAY));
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

async function createRule(api: Api, body: Record<string, unknown>): Promise<RecurringDetail> {
  const res = await api.post('/api/recurring', body);
  if (res.status !== 201) throw new Error(`${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data;
}

const detail = async (api: Api, id: string) =>
  (await api.get(`/api/recurring/${id}`)).body.data as RecurringDetail;

const transactionsOf = async (api: Api) =>
  ((await api.get('/api/transactions?limit=100')).body.data as TransactionList).transactions;

/** Moves the clock and returns an API client with a token valid at that time. */
async function later(user: TestUser, iso: string) {
  vi.setSystemTime(new Date(iso));
  return ctx.as(await ctx.reauth(user));
}

describe('recurring transactions', () => {
  it('posts past dates on creation, then schedules the next one', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    const rule = await createRule(api, {
      type: 'income',
      accountId,
      categoryId: await categoryId(user.userId, 'salary'),
      amount: '10000000',
      description: 'Salary',
      frequency: 'monthly',
      startDate: '2026-09-25',
    });
    expect(rule).toMatchObject({
      status: 'active',
      nextDate: '2026-11-25',
      confirmFirst: false,
      interval: 1,
      upcoming: ['2026-11-25', '2026-12-25', '2027-01-25', '2027-02-25', '2027-03-25'],
    });
    expect(rule.occurrences.map((o) => [o.date, o.status])).toEqual([
      ['2026-10-25', 'posted'],
      ['2026-09-25', 'posted'],
    ]);
    const posted = await transactionsOf(api);
    expect(posted.map((t) => [t.occurredOn, t.amount, t.description])).toEqual([
      ['2026-10-25', '10000000.0000', 'Salary'],
      ['2026-09-25', '10000000.0000', 'Salary'],
    ]);
    expect(rule.occurrences.map((o) => o.transactionId).sort()).toEqual(
      posted.map((t) => t.id).sort(),
    );
  });

  it('never posts a date twice, even with overlapping and stale runs', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    const rule = await createRule(api, {
      type: 'expense',
      accountId,
      categoryId: await categoryId(user.userId, 'eating_out'),
      amount: '50000',
      description: 'Team lunch',
      frequency: 'weekly',
      startDate: '2026-11-02',
    });
    expect((await transactionsOf(api)).length).toBe(3); // 2, 9 and 16 Nov
    const runs = await Promise.all([1, 2, 3].map(() => api.post('/api/recurring/run')));
    for (const run of runs)
      expect(run.body.data as RecurringRunResult).toEqual({ posted: 0, pending: 0, failed: 0 });

    // A runner working from a stale next date still can't post again.
    await ctx.testDb.client.query(
      "update app.recurring_rules set next_date = '2026-11-02' where id = $1",
      [rule.id],
    );
    expect((await api.post('/api/recurring/run')).body.data).toEqual({
      posted: 0,
      pending: 0,
      failed: 0,
    });
    expect((await transactionsOf(api)).length).toBe(3);
    expect((await detail(api, rule.id)).nextDate).toBe('2026-11-23');

    // A week later: exactly one more.
    const next = await later(user, '2026-11-23T05:00:00Z');
    expect((await next.post('/api/recurring/run')).body.data).toEqual({
      posted: 1,
      pending: 0,
      failed: 0,
    });
    expect((await transactionsOf(next)).length).toBe(4);
  });

  it('holds "Confirm first" dates until confirmed (with the real amount) or skipped', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    const rule = await createRule(api, {
      type: 'expense',
      accountId,
      categoryId: await categoryId(user.userId, 'utilities'),
      amount: '400000',
      description: 'Electricity',
      frequency: 'monthly',
      startDate: '2026-10-05',
      confirmFirst: true,
    });
    expect(rule.occurrences.map((o) => o.status)).toEqual(['pending', 'pending']);
    expect(await transactionsOf(api)).toHaveLength(0);
    const list = (await api.get('/api/recurring')).body.data as RecurringList;
    expect(list.pending.map((o) => [o.date, o.label])).toEqual([
      ['2026-10-05', 'Electricity'],
      ['2026-11-05', 'Electricity'],
    ]);
    expect(list.rules[0]).toMatchObject({ pendingCount: 2 });

    const [october, november] = list.pending as [OccurrenceDto, OccurrenceDto];
    const confirmed = await api.post(`/api/recurring/occurrences/${october.id}/confirm`, {
      amount: '412750',
    });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.data).toMatchObject({ status: 'posted' });
    const [bill] = await transactionsOf(api);
    expect(bill).toMatchObject({
      occurredOn: '2026-10-05',
      amount: '412750.0000',
      description: 'Electricity',
    });

    expect(
      (await api.post(`/api/recurring/occurrences/${november.id}/skip`)).body.data,
    ).toMatchObject({ status: 'skipped' });
    expect(await transactionsOf(api)).toHaveLength(1);
    expect((await api.post(`/api/recurring/occurrences/${october.id}/confirm`)).status).toBe(409);
    expect((await api.post(`/api/recurring/occurrences/${november.id}/skip`)).status).toBe(409);
  });

  it('records a failure with its reason when a date can’t be posted, and retries', async () => {
    const { user, api } = await ctx.onboardedUser();
    const wallet = (await api.post('/api/accounts', { name: 'GoPay', kind: 'e_wallet' })).body.data;
    const rule = await createRule(api, {
      type: 'expense',
      accountId: wallet.id,
      categoryId: await categoryId(user.userId, 'transport'),
      amount: '15000',
      description: 'Ojek',
      frequency: 'daily',
      startDate: '2026-11-18',
    });
    await api.post(`/api/accounts/${wallet.id}/archive`, { version: 1 });

    const next = await later(user, '2026-11-19T05:00:00Z');
    expect((await next.post('/api/recurring/run')).body.data).toEqual({
      posted: 0,
      pending: 0,
      failed: 2,
    });
    const list = (await next.get('/api/recurring')).body.data as RecurringList;
    expect(list.failed.map((o) => [o.date, o.reason])).toEqual([
      ['2026-11-19', 'This account is archived. Restore it to add transactions.'],
      ['2026-11-18', 'This account is archived. Restore it to add transactions.'],
    ]);
    expect((await detail(next, rule.id)).nextDate).toBe('2026-11-20');

    await next.post(`/api/accounts/${wallet.id}/unarchive`, { version: 2 });
    const retry = await next.post(`/api/recurring/occurrences/${list.failed[1]!.id}/confirm`);
    expect(retry.body.data).toMatchObject({ status: 'posted', date: '2026-11-18' });
    expect((await transactionsOf(next)).map((t) => t.occurredOn)).toEqual(['2026-11-18']);
  });

  it('skips dates while paused and continues from today on resume', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    const rule = await createRule(api, {
      type: 'expense',
      accountId,
      categoryId: await categoryId(user.userId, 'groceries'),
      amount: '250000',
      frequency: 'weekly',
      startDate: '2026-11-02',
    });
    expect(
      (await api.post(`/api/recurring/${rule.id}/pause`, { version: 1 })).body.data,
    ).toMatchObject({
      status: 'paused',
      upcoming: [],
    });
    const next = await later(user, '2026-11-30T05:00:00Z');
    expect((await next.post('/api/recurring/run')).body.data).toEqual({
      posted: 0,
      pending: 0,
      failed: 0,
    });
    const resumed = await next.post(`/api/recurring/${rule.id}/resume`, { version: 2 });
    expect(resumed.body.data).toMatchObject({ status: 'active', nextDate: '2026-12-07' });
    // 23 Nov passed while paused and is not posted; 30 Nov (today) is.
    expect((await transactionsOf(next)).map((t) => t.occurredOn)).toEqual([
      '2026-11-30',
      '2026-11-16',
      '2026-11-09',
      '2026-11-02',
    ]);
    expect((await next.post(`/api/recurring/${rule.id}/resume`, { version: 3 })).status).toBe(409);
  });

  it('ends on its own after the end date, or when ended', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    const short = await createRule(api, {
      type: 'expense',
      accountId,
      categoryId: await categoryId(user.userId, 'health'),
      amount: '30000',
      frequency: 'daily',
      startDate: '2026-11-14',
      endDate: '2026-11-15',
    });
    expect(short).toMatchObject({ status: 'ended', nextDate: null, upcoming: [] });
    expect(short.occurrences).toHaveLength(2);

    const gym = await createRule(api, {
      type: 'expense',
      accountId,
      categoryId: await categoryId(user.userId, 'health'),
      amount: '300000',
      frequency: 'monthly',
      startDate: '2026-12-01',
    });
    const ended = await api.post(`/api/recurring/${gym.id}/end`, { version: 1 });
    expect(ended.body.data).toMatchObject({ status: 'ended', nextDate: null });
    const next = await later(user, '2026-12-02T05:00:00Z');
    expect((await next.post('/api/recurring/run')).body.data).toEqual({
      posted: 0,
      pending: 0,
      failed: 0,
    });
  });

  it('edits never re-post handled dates; deleting keeps the transactions', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    const salary = await categoryId(user.userId, 'salary');
    const rule = await createRule(api, {
      type: 'income',
      accountId,
      categoryId: salary,
      amount: '1000000',
      frequency: 'monthly',
      startDate: '2026-10-01',
    });
    const edited = await api.put(`/api/recurring/${rule.id}`, {
      type: 'income',
      accountId,
      categoryId: salary,
      amount: '1250000',
      frequency: 'monthly',
      startDate: '2026-10-15',
      version: 1,
    });
    expect(edited.status).toBe(200);
    // Handled: 1 Oct, 1 Nov. The new schedule continues after them: 15 Nov is due today.
    expect((await transactionsOf(api)).map((t) => [t.occurredOn, t.amount])).toEqual([
      ['2026-11-15', '1250000.0000'],
      ['2026-11-01', '1000000.0000'],
      ['2026-10-01', '1000000.0000'],
    ]);
    expect(edited.body.data).toMatchObject({ nextDate: '2026-12-15', version: 2 });
    expect(
      (await api.put(`/api/recurring/${rule.id}`, { ...edited.body.data, version: 1 })).status,
    ).toBe(400);

    // Deleting one posted transaction doesn't bring it back.
    const [latest] = await transactionsOf(api);
    await api.delete(`/api/transactions/${latest!.id}?version=1`);
    expect((await api.post('/api/recurring/run')).body.data).toEqual({
      posted: 0,
      pending: 0,
      failed: 0,
    });
    expect((await detail(api, rule.id)).occurrences[0]).toMatchObject({
      date: '2026-11-15',
      transactionId: null,
    });

    expect((await api.delete(`/api/recurring/${rule.id}`)).status).toBe(204);
    expect((await api.get(`/api/recurring/${rule.id}`)).status).toBe(404);
    expect(await transactionsOf(api)).toHaveLength(2);
  });

  it('converts foreign-currency dates at each date’s ECB rate; transfers need the received amount', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    const wise = (await api.post('/api/accounts', { name: 'Wise', kind: 'bank', currency: 'USD' }))
      .body.data;
    await createRule(api, {
      type: 'expense',
      accountId: wise.id,
      categoryId: await categoryId(user.userId, 'subscriptions'),
      amount: '9.99',
      description: 'Streaming',
      frequency: 'monthly',
      startDate: '2026-10-11', // a Sunday: Friday's rate applies
    });
    const posted = (await transactionsOf(api)).find(
      (t) => t.occurredOn === '2026-10-11',
    ) as TransactionDto;
    expect(posted).toMatchObject({
      currency: 'USD',
      baseAmount: '159840.0000',
      fxRateDate: '2026-10-09',
      fxSource: 'ecb',
    });

    const missing = await api.post('/api/recurring', {
      type: 'transfer',
      accountId,
      counterAccountId: wise.id,
      amount: '1000000',
      frequency: 'monthly',
      startDate: '2026-12-01',
    });
    expect(missing.status).toBe(400);
    expect(missing.body.error.details[0].path).toBe('counterAmount');
  });

  it('validates rules and keeps them private', async () => {
    const a = await ctx.onboardedUser();
    const b = await ctx.onboardedUser();
    const salary = await categoryId(a.user.userId, 'salary');
    const groceries = await categoryId(a.user.userId, 'groceries');
    const base = {
      type: 'expense',
      accountId: a.accountId,
      categoryId: groceries,
      amount: '1000',
      frequency: 'monthly',
      startDate: '2026-12-01',
    };
    const cases: [Record<string, unknown>, string][] = [
      [{ ...base, categoryId: salary }, 'categoryId'],
      [{ ...base, endDate: '2026-11-01' }, 'endDate'],
      [{ ...base, interval: 0 }, 'interval'],
      [{ ...base, frequency: 'hourly' }, 'frequency'],
      [{ ...base, accountId: b.accountId }, 'accountId'],
      [{ ...base, amount: '0' }, 'amount'],
    ];
    for (const [body, path] of cases) {
      const res = await a.api.post('/api/recurring', body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.details.map((d: { path: string }) => d.path)).toContain(path);
    }

    const rule = await createRule(a.api, { ...base, confirmFirst: true, startDate: '2026-11-01' });
    const pending = rule.occurrences[0]!;
    expect((await b.api.get(`/api/recurring/${rule.id}`)).status).toBe(404);
    expect((await b.api.post(`/api/recurring/${rule.id}/pause`, { version: 1 })).status).toBe(404);
    expect((await b.api.delete(`/api/recurring/${rule.id}`)).status).toBe(404);
    expect((await b.api.post(`/api/recurring/occurrences/${pending.id}/confirm`)).status).toBe(404);
    expect((await b.api.post(`/api/recurring/occurrences/${pending.id}/skip`)).status).toBe(404);
    expect(((await b.api.get('/api/recurring')).body.data as RecurringList).rules).toHaveLength(0);

    // An account used by a schedule can't be deleted (archive it instead).
    const wallet = (await a.api.post('/api/accounts', { name: 'Cash', kind: 'cash' })).body.data;
    await createRule(a.api, { ...base, accountId: wallet.id, startDate: '2027-01-01' });
    const blocked = await a.api.delete(`/api/accounts/${wallet.id}`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.message).toContain('recurring transaction');
  });
});

describe('overview', () => {
  it('lists the next 7 days of recurring dates and what waits for confirmation', async () => {
    const { user, accountId, api } = await ctx.onboardedUser();
    await createRule(api, {
      type: 'expense',
      accountId,
      categoryId: await categoryId(user.userId, 'groceries'),
      amount: '250000',
      description: 'Groceries run',
      frequency: 'weekly',
      startDate: '2026-11-09',
    });
    await createRule(api, {
      type: 'expense',
      accountId,
      categoryId: await categoryId(user.userId, 'utilities'),
      amount: '400000',
      description: 'Water',
      frequency: 'monthly',
      startDate: '2026-10-20',
      confirmFirst: true,
    });
    const overview = (await api.get('/api/overview')).body.data as {
      upcoming: { date: string; label: string; confirmFirst: boolean }[];
      pendingConfirmations: number;
    };
    expect(overview.upcoming.map((u) => [u.date, u.label, u.confirmFirst])).toEqual([
      ['2026-11-20', 'Water', true],
      ['2026-11-23', 'Groceries run', false],
    ]);
    expect(overview.pendingConfirmations).toBe(1);
  });
});

describe('daily cron job', () => {
  const secret = 's'.repeat(40);
  const cronApp = () =>
    createApp({
      db: ctx.testDb.db,
      verifyToken: ctx.verifyToken,
      corsOrigins: [],
      rateProvider: ctx.rates,
      cronSecret: secret,
      logger: silentLogger,
    });

  it('is off without a secret and refuses wrong tokens', async () => {
    expect((await request(ctx.app).get('/api/cron/daily')).status).toBe(503);
    expect((await request(cronApp()).get('/api/cron/daily')).status).toBe(401);
    const wrong = await request(cronApp())
      .get('/api/cron/daily')
      .set('Authorization', `Bearer ${'x'.repeat(40)}`);
    expect(wrong.status).toBe(401);
  });

  it('posts what is due for every user, and a repeat run posts nothing', async () => {
    const people = [await ctx.onboardedUser(), await ctx.onboardedUser()];
    for (const p of people) {
      await createRule(p.api, {
        type: 'expense',
        accountId: p.accountId,
        categoryId: await categoryId(p.user.userId, 'transport'),
        amount: '20000',
        frequency: 'daily',
        startDate: '2026-11-17',
      });
    }
    vi.setSystemTime(new Date('2026-11-18T01:00:00Z')); // 08:00 in Jakarta
    const first = await request(cronApp())
      .get('/api/cron/daily')
      .set('Authorization', `Bearer ${secret}`);
    expect(first.status).toBe(200);
    expect(first.body.data).toMatchObject({ posted: 4, failed: 0, stoppedEarly: false });
    expect(first.body.data.users).toBeGreaterThanOrEqual(2);
    const again = await request(cronApp())
      .get('/api/cron/daily')
      .set('Authorization', `Bearer ${secret}`);
    expect(again.body.data).toMatchObject({ posted: 0 });
    for (const p of people) {
      const api = ctx.as(await ctx.reauth(p.user));
      expect((await transactionsOf(api)).map((t) => t.occurredOn)).toEqual([
        '2026-11-18',
        '2026-11-17',
      ]);
    }
  });
});
