import { describe, expect, it } from 'vitest';
import { DASHBOARD_WIDGETS, dashboardLayoutSchema, normalizeDashboard } from './dashboard.js';

describe('dashboard layout', () => {
  it('falls back to the default for nothing or nonsense', () => {
    const def = { order: [...DASHBOARD_WIDGETS], hidden: [] };
    expect(normalizeDashboard(null)).toEqual(def);
    expect(normalizeDashboard('cash_flow')).toEqual(def);
    expect(normalizeDashboard({ order: 'x', hidden: 5 })).toEqual(def);
  });

  it('keeps the chosen order, drops unknown sections and adds new ones at the end', () => {
    expect(
      normalizeDashboard({
        order: ['accounts', 'gone', 'accounts', 'recent'],
        hidden: ['gone', 'recent', 'recent'],
      }),
    ).toEqual({
      order: [
        'accounts',
        'recent',
        'cash_flow',
        'budgets',
        'upcoming',
        'pace',
        'spending',
        'insights',
        'goals',
      ],
      hidden: ['recent'],
    });
  });

  it('validates saved layouts strictly', () => {
    expect(dashboardLayoutSchema.safeParse({ order: ['goals'], hidden: ['goals'] }).success).toBe(
      true,
    );
    expect(dashboardLayoutSchema.safeParse({ order: ['goals', 'goals'], hidden: [] }).success).toBe(
      false,
    );
    expect(dashboardLayoutSchema.safeParse({ order: ['weather'], hidden: [] }).success).toBe(false);
    expect(dashboardLayoutSchema.safeParse({ order: [], hidden: [], extra: 1 }).success).toBe(
      false,
    );
  });
});
