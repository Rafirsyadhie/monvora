import { DASHBOARD_WIDGETS } from '@monvora/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, meResponseSchema } from '@monvora/shared';
import { createTestContext, type TestContext } from './context.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(() => ctx.close());

describe('POST /api/onboarding', () => {
  it('saves the profile, copies default categories and creates the first account', async () => {
    const user = await ctx.newUser();
    const res = await ctx.as(user).post('/api/onboarding', {
      ...ctx.defaultOnboarding,
      displayName: '  Rina  ',
      firstAccount: { name: 'Cash wallet', kind: 'cash', openingBalance: '250000.50' },
    });

    expect(res.status).toBe(201);
    const me = meResponseSchema.parse(res.body.data.me);
    expect(me.profile.displayName).toBe('Rina');
    expect(me.profile.onboardingCompletedAt).not.toBeNull();
    expect(me.preferences.financialGoals).toEqual(['track_spending']);
    expect(me.capabilities.canChangeBaseCurrency).toBe(false);

    const { rows: categories } = await ctx.testDb.client.query<{ n: number }>(
      'select count(*)::int as n from app.transaction_categories where user_id = $1',
      [user.userId],
    );
    expect(categories[0]?.n).toBe(DEFAULT_CATEGORIES.length);

    const { rows: accounts } = await ctx.testDb.client.query<{
      name: string;
      currency: string;
      opening_balance: string;
      opening_date: string;
    }>(
      `select name, currency, opening_balance, to_char(opening_date, 'YYYY-MM-DD') as opening_date
       from app.financial_accounts where user_id = $1`,
      [user.userId],
    );
    expect(accounts).toHaveLength(1);
    expect(accounts[0]).toMatchObject({
      name: 'Cash wallet',
      currency: 'IDR',
      opening_balance: '250000.5000',
    });
    expect(accounts[0]?.opening_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('refuses to run twice and never duplicates categories', async () => {
    const { user, api } = await ctx.onboardedUser();
    const again = await api.post('/api/onboarding', ctx.defaultOnboarding);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('CONFLICT');

    const { rows } = await ctx.testDb.client.query<{ n: number }>(
      'select count(*)::int as n from app.transaction_categories where user_id = $1',
      [user.userId],
    );
    expect(rows[0]?.n).toBe(DEFAULT_CATEGORIES.length);
  });

  it.each([
    ['missing first account', { firstAccount: undefined }],
    ['invalid time zone', { timezone: 'Mars/Olympus' }],
    ['unsupported currency', { baseCurrency: 'XYZ' }],
    [
      'opening balance with too many decimals',
      { firstAccount: { name: 'A', kind: 'cash', openingBalance: '1.23456' } },
    ],
    ['unknown field', { extra: true }],
  ])('rejects %s with field details', async (_label, override) => {
    const user = await ctx.newUser();
    const res = await ctx
      .as(user)
      .post('/api/onboarding', { ...ctx.defaultOnboarding, ...override });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(res.body.error.details)).toBe(true);
  });

  it('leaves nothing behind when validation fails', async () => {
    const user = await ctx.newUser();
    await ctx.as(user).post('/api/onboarding', { ...ctx.defaultOnboarding, timezone: 'Nope/Nope' });
    const me = await ctx.as(user).get('/api/me');
    expect(me.body.data.profile.onboardingCompletedAt).toBeNull();
  });
});

describe('PATCH /api/me', () => {
  it('updates profile and preference fields together', async () => {
    const { api } = await ctx.onboardedUser();
    const res = await api.patch('/api/me', {
      displayName: 'Rina W.',
      numberLocale: 'en-US',
      timezone: 'Asia/Makassar',
      weekStartsOn: 0,
      theme: 'dark',
      budgetAlertThreshold: 90,
      financialGoals: ['pay_off_debt', 'grow_net_worth'],
    });
    expect(res.status).toBe(200);
    expect(res.body.data.profile).toMatchObject({
      displayName: 'Rina W.',
      numberLocale: 'en-US',
      timezone: 'Asia/Makassar',
      weekStartsOn: 0,
    });
    expect(res.body.data.preferences).toEqual({
      theme: 'dark',
      budgetAlertThreshold: 90,
      financialGoals: ['pay_off_debt', 'grow_net_worth'],
      dashboard: { order: [...DASHBOARD_WIDGETS], hidden: [] },
    });
  });

  it('lets the base currency change only before any account exists', async () => {
    const fresh = await ctx.newUser();
    const before = await ctx.as(fresh).patch('/api/me', { baseCurrency: 'USD' });
    expect(before.status).toBe(200);
    expect(before.body.data.profile.baseCurrency).toBe('USD');

    const { api } = await ctx.onboardedUser();
    const after = await api.patch('/api/me', { baseCurrency: 'USD' });
    expect(after.status).toBe(409);
    const same = await api.patch('/api/me', { baseCurrency: 'IDR' });
    expect(same.status).toBe(200);
  });

  it.each([
    ['an empty body', {}],
    ['an unknown field', { isDemo: true }],
    ['a threshold out of range', { budgetAlertThreshold: 20 }],
    ['an unsupported week start', { weekStartsOn: 3 }],
    ['an unsupported number format', { numberLocale: 'fr-FR' }],
  ])('rejects %s', async (_label, body) => {
    const { api } = await ctx.onboardedUser();
    const res = await api.patch('/api/me', body);
    expect(res.status).toBe(400);
  });

  it('cannot flip the demo flag or touch another user', async () => {
    const a = await ctx.onboardedUser();
    const b = await ctx.onboardedUser({ displayName: 'Budi' });
    await a.api.patch('/api/me', { displayName: 'Changed by A' });
    const bMe = await b.api.get('/api/me');
    expect(bMe.body.data.profile.displayName).toBe('Budi');
  });
});
