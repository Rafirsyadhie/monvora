import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, INSIGHT_RULES, type AccountDto, type InsightsDto } from '@monvora/shared';
import { buildDemoPlan, DEMO_ACCOUNTS, type DemoPlan } from '../src/modules/demo/demo-plan.js';
import { DEMO_CAPACITY, deleteExpiredDemos } from '../src/modules/demo/demo.service.js';
import { createTestContext, type TestContext } from './context.js';

let ctx: TestContext;
beforeAll(async () => {
  // Tuesday 17 November 2026, noon in Jakarta.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-17T05:00:00Z'));
  ctx = await createTestContext();
});
afterAll(async () => {
  await ctx.close();
  vi.useRealTimers();
});
// Every demo here starts from the same address; the per-network limit has its own tests.
beforeEach(() => ctx.testDb.client.exec('delete from app.rate_limits'));

async function count(table: string, userId: string) {
  const { rows } = await ctx.testDb.client.query<{ n: number }>(
    `select count(*)::int as n from app.${table} where user_id = $1`,
    [userId],
  );
  return rows[0]!.n;
}

/** Spending per month as the app counts it: expenses (rules included) and loan interest. */
function monthlySpending(plan: DemoPlan) {
  const totals = new Map<string, number>();
  const add = (date: string, amount: number) =>
    totals.set(date.slice(0, 7), (totals.get(date.slice(0, 7)) ?? 0) + amount);
  for (const e of plan.entries) if (e.type === 'expense') add(e.date, e.amount);
  for (const r of plan.rules) {
    if (r.type !== 'expense' || r.confirmFirst) continue;
    for (let d = r.startDate; d <= plan.today; d = addDays(d, 1)) {
      if (d.slice(8) === r.startDate.slice(8)) add(d, r.amount);
    }
  }
  for (const p of plan.payments) add(p.date, p.interest);
  return totals;
}

describe('demo plan', () => {
  it('never overdraws an everyday account, whatever the day it starts', () => {
    for (let today = '2026-01-01'; today <= '2027-12-31'; today = addDays(today, 3)) {
      const plan = buildDemoPlan(today);
      for (const key of ['bank', 'wallet', 'cash', 'savings'] as const) {
        expect(plan.lowest[key], `${key} on ${today}`).toBeGreaterThanOrEqual(0);
      }
      expect(plan.entries.every((e) => e.date >= plan.start && e.date <= today)).toBe(true);
    }
  });

  it('has enough history for the insight rules to find something', () => {
    for (const today of ['2026-11-17', '2026-03-02', '2027-01-31', '2026-07-09']) {
      const plan = buildDemoPlan(today);
      const totals = monthlySpending(plan);
      const months = [...totals.keys()].sort();
      const last = months.at(-2)!; // the last complete month
      const before = months.slice(-5, -2).map((m) => totals.get(m)!);
      const average = before.reduce((a, b) => a + b, 0) / before.length;
      expect(totals.get(last)! / average - 1, today).toBeGreaterThanOrEqual(
        INSIGHT_RULES.spendingChange.minRatio,
      );
      const shopping = plan.entries.filter(
        (e) => e.category === 'shopping' && e.description !== 'Phone screen repair',
      );
      expect(shopping.length, today).toBeGreaterThanOrEqual(INSIGHT_RULES.largeExpense.minHistory);
    }
  });
});

describe('POST /api/demo', () => {
  it('sets up six months of example data for an anonymous session, once', async () => {
    const demo = await ctx.newDemoUser();
    const api = ctx.as(demo);
    const started = await api.post('/api/demo');
    expect(started.status).toBe(201);
    expect(started.body.data.profile).toMatchObject({
      isDemo: true,
      displayName: 'Demo',
      baseCurrency: 'IDR',
      timezone: 'Asia/Jakarta',
    });
    expect(started.body.data.profile.onboardingCompletedAt).not.toBeNull();

    const plan = buildDemoPlan('2026-11-17');
    expect(plan.start).toBe('2026-06-01');

    // Balances computed by the app match the plan's own bookkeeping.
    const accounts = (await api.get('/api/accounts')).body.data.accounts as AccountDto[];
    expect(accounts).toHaveLength(DEMO_ACCOUNTS.length);
    for (const a of DEMO_ACCOUNTS) {
      const account = accounts.find((x) => x.name === a.name)!;
      expect(Number(account.balance), a.name).toBe(plan.balances[a.key]);
    }

    expect(await count('transactions', demo.userId)).toBeGreaterThan(400);
    expect(await count('budgets', demo.userId)).toBe(4);
    expect(await count('savings_goals', demo.userId)).toBe(2);
    expect(await count('debt_terms', demo.userId)).toBe(2);
    expect(await count('recurring_rules', demo.userId)).toBe(8);
    expect(await count('manual_assets', demo.userId)).toBe(1);

    const insights = (await api.get('/api/insights')).body.data as InsightsDto;
    const rules = insights.insights.map((i) => i.rule);
    expect(rules).toEqual(
      expect.arrayContaining(['spending_change', 'large_expense', 'possible_subscription']),
    );

    // A retry (or a second tab) returns the same demo instead of a second copy.
    const again = await api.post('/api/demo');
    expect(again.status).toBe(200);
    expect(await count('financial_accounts', demo.userId)).toBe(DEMO_ACCOUNTS.length);
  });

  it('is only for anonymous sessions, and they skip regular onboarding', async () => {
    const real = await ctx.newUser();
    const refused = await ctx.as(real).post('/api/demo');
    expect(refused.status).toBe(403);
    expect(await count('financial_accounts', real.userId)).toBe(0);

    const demo = await ctx.newDemoUser();
    const onboarding = await ctx.as(demo).post('/api/onboarding', ctx.defaultOnboarding);
    expect(onboarding.status).toBe(403);
  });

  it('waits when too many demos exist', async () => {
    await ctx.testDb.client.exec(`
      with users as (
        insert into auth.users (id, is_anonymous)
        select gen_random_uuid(), true from generate_series(1, ${DEMO_CAPACITY + 1})
        returning id
      )
      insert into app.user_profiles (id, is_demo) select id, true from users;
    `);
    const demo = await ctx.newDemoUser();
    const res = await ctx.as(demo).post('/api/demo');
    expect(res.status).toBe(503);
    expect(res.body.error.message).toBe('The demo is busy right now. Try again in a while.');
    await ctx.testDb.client.exec(`
      delete from auth.users where is_anonymous and id not in (select id from app.user_profiles where onboarding_completed_at is not null);
    `);
  });
});

describe('ending demos', () => {
  it('DELETE /api/demo removes the demo and every record at once', async () => {
    const demo = await ctx.newDemoUser();
    await ctx.as(demo).post('/api/demo');
    expect(await count('transactions', demo.userId)).toBeGreaterThan(0);

    const ended = await ctx.as(demo).delete('/api/demo');
    expect(ended.status).toBe(204);
    expect(await count('transactions', demo.userId)).toBe(0);
    const { rows } = await ctx.testDb.client.query('select 1 from auth.users where id = $1', [
      demo.userId,
    ]);
    expect(rows).toHaveLength(0);

    const real = await ctx.onboardedUser();
    expect((await real.api.delete('/api/demo')).status).toBe(403);
    expect(await count('financial_accounts', real.user.userId)).toBe(1);
  });

  it('the daily job deletes demos older than 24 hours and nothing else', async () => {
    const now = new Date();
    const old = await ctx.newDemoUser({ createdAt: new Date(now.getTime() - 25 * 3_600_000) });
    const fresh = await ctx.newDemoUser({ createdAt: new Date(now.getTime() - 2 * 3_600_000) });
    for (const d of [old, fresh]) expect((await ctx.as(d).post('/api/demo')).status).toBe(201);
    // A real account, as old as the expired demo.
    const realId = await ctx.testDb.createAuthUser('old@example.com', {
      createdAt: new Date(now.getTime() - 30 * 24 * 3_600_000),
    });

    expect(await deleteExpiredDemos(ctx.testDb.db, undefined, now)).toBe(1);
    expect(await count('transactions', old.userId)).toBe(0);
    expect(await count('transactions', fresh.userId)).toBeGreaterThan(0);
    const { rows } = await ctx.testDb.client.query<{ id: string }>(
      'select id from auth.users where id = any($1)',
      [[old.userId, fresh.userId, realId]],
    );
    expect(rows.map((r) => r.id).sort()).toEqual([fresh.userId, realId].sort());
    expect(await deleteExpiredDemos(ctx.testDb.db, undefined, now)).toBe(0);
  });

  it('falls back to deleting the records when auth users can’t be deleted', async () => {
    const demo = await ctx.newDemoUser();
    await ctx.as(demo).post('/api/demo');
    await ctx.testDb.client.exec(`
      create function deny_delete() returns trigger language plpgsql as $$
        begin raise exception 'permission denied for table users' using errcode = '42501'; end $$;
      create trigger deny_delete before delete on auth.users for each row execute function deny_delete();
    `);
    try {
      expect((await ctx.as(demo).delete('/api/demo')).status).toBe(204);
      expect(await count('transactions', demo.userId)).toBe(0);
      const { rows } = await ctx.testDb.client.query(
        'select 1 from app.user_profiles where id = $1',
        [demo.userId],
      );
      expect(rows).toHaveLength(0);
    } finally {
      await ctx.testDb.client.exec(
        'drop trigger deny_delete on auth.users; drop function deny_delete();',
      );
    }
  });
});
