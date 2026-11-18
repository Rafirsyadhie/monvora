import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DASHBOARD_WIDGETS, type MeResponse } from '@monvora/shared';
import { createTestContext, type TestContext } from './context.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(() => ctx.close());

const me = async (api: ReturnType<TestContext['as']>) =>
  (await api.get('/api/me')).body.data as MeResponse;

describe('dashboard layout', () => {
  it('starts with every section in the default order', async () => {
    const { api } = await ctx.onboardedUser();
    expect((await me(api)).preferences.dashboard).toEqual({
      order: [...DASHBOARD_WIDGETS],
      hidden: [],
    });
  });

  it('saves order and hidden sections per user, and resets', async () => {
    const owner = await ctx.onboardedUser();
    const other = await ctx.onboardedUser();
    const order = [
      'accounts',
      'cash_flow',
      'budgets',
      'insights',
      'spending',
      'recent',
      'upcoming',
      'goals',
    ];
    const saved = await owner.api.patch('/api/me', {
      dashboard: { order, hidden: ['spending', 'goals'] },
    });
    expect(saved.status).toBe(200);
    // Sections added later (the pace) follow the saved ones.
    expect((saved.body.data as MeResponse).preferences.dashboard).toEqual({
      order: [...order, 'pace'],
      hidden: ['spending', 'goals'],
    });
    expect((await me(owner.api)).preferences.dashboard.order).toEqual([...order, 'pace']);
    expect((await me(other.api)).preferences.dashboard.hidden).toEqual([]);

    // A partial order keeps the rest after it, in the default order.
    const partial = await owner.api.patch('/api/me', {
      dashboard: { order: ['goals', 'accounts'], hidden: [] },
    });
    expect((partial.body.data as MeResponse).preferences.dashboard.order).toEqual([
      'goals',
      'accounts',
      'cash_flow',
      'budgets',
      'upcoming',
      'pace',
      'spending',
      'insights',
      'recent',
    ]);

    const reset = await owner.api.patch('/api/me', { dashboard: null });
    expect((reset.body.data as MeResponse).preferences.dashboard).toEqual({
      order: [...DASHBOARD_WIDGETS],
      hidden: [],
    });
  });

  it('refuses unknown, repeated or extra fields', async () => {
    const { api } = await ctx.onboardedUser();
    for (const dashboard of [
      { order: ['cash_flow', 'cash_flow'], hidden: [] },
      { order: ['weather'], hidden: [] },
      { order: [], hidden: ['accounts', 'accounts'] },
      { order: [], hidden: [], columns: 3 },
    ]) {
      expect((await api.patch('/api/me', { dashboard })).status).toBe(400);
    }
  });

  it('reads older stored layouts safely', async () => {
    const { api, user } = await ctx.onboardedUser();
    await ctx.testDb.client.query(
      `update app.user_preferences set dashboard = $1::jsonb where user_id = $2`,
      [
        JSON.stringify({
          order: ['retired_widget', 'recent', 'recent'],
          hidden: ['retired_widget', 'goals'],
        }),
        user.userId,
      ],
    );
    expect((await me(api)).preferences.dashboard).toEqual({
      order: [
        'recent',
        'cash_flow',
        'budgets',
        'upcoming',
        'pace',
        'spending',
        'insights',
        'goals',
        'accounts',
      ],
      hidden: ['goals'],
    });
  });
});
