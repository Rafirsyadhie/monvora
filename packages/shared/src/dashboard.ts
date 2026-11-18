import { z } from 'zod';

/**
 * The Overview's sections, in their default order: most important first. The
 * answer (key figures), then what to act on (budgets, what's due), then why
 * (pace, categories, insights), then detail (recent entries, goals, balances).
 * Layouts nobody customized are stored as null, so they follow this order.
 */
export const DASHBOARD_WIDGETS = [
  'cash_flow',
  'budgets',
  'upcoming',
  'pace',
  'spending',
  'insights',
  'recent',
  'goals',
  'accounts',
] as const;
export type DashboardWidget = (typeof DASHBOARD_WIDGETS)[number];

export const DASHBOARD_WIDGET_INFO: Record<
  DashboardWidget,
  /** `top` spans the page above the two columns; `main` is the wide column, `side` the narrow. */
  { label: string; description: string; column: 'top' | 'main' | 'side' }
> = {
  // The id predates the key figures; kept so saved layouts and exports stay valid.
  cash_flow: {
    label: 'Key figures',
    description: 'What’s left, spending, net worth and what’s due this week',
    column: 'top',
  },
  pace: {
    label: 'Spending pace',
    description: 'Spending day by day against the period before',
    column: 'top',
  },
  insights: { label: 'Insights', description: 'What stands out in your records', column: 'main' },
  spending: { label: 'Where the money went', description: 'Spending by category', column: 'main' },
  recent: { label: 'Recent transactions', description: 'The latest entries', column: 'main' },
  budgets: { label: 'Budgets', description: 'Limits and pace this period', column: 'side' },
  upcoming: {
    label: 'Coming up',
    description: 'Recurring dates and debt payments this week',
    column: 'side',
  },
  goals: { label: 'Goals', description: 'Progress on what you’re saving for', column: 'side' },
  accounts: { label: 'Accounts', description: 'Balances and net worth', column: 'side' },
};

const unique = (values: readonly string[]) => new Set(values).size === values.length;

/** The order of the Overview's sections and which are hidden. */
export const dashboardLayoutSchema = z
  .object({
    order: z.array(z.enum(DASHBOARD_WIDGETS)).max(DASHBOARD_WIDGETS.length),
    hidden: z.array(z.enum(DASHBOARD_WIDGETS)).max(DASHBOARD_WIDGETS.length),
  })
  .strict()
  .refine((l) => unique(l.order), {
    path: ['order'],
    message: 'Each section can appear only once.',
  })
  .refine((l) => unique(l.hidden), {
    path: ['hidden'],
    message: 'Each section can be hidden only once.',
  });
export type DashboardLayout = z.infer<typeof dashboardLayoutSchema>;

export const DEFAULT_DASHBOARD: DashboardLayout = { order: [...DASHBOARD_WIDGETS], hidden: [] };

/**
 * A complete layout from whatever is stored: unknown sections are dropped,
 * sections added since are appended in their default order, and anything
 * unreadable falls back to the default.
 */
export function normalizeDashboard(stored: unknown): DashboardLayout {
  if (!stored || typeof stored !== 'object') return DEFAULT_DASHBOARD;
  const raw = stored as { order?: unknown; hidden?: unknown };
  const known = (v: unknown): v is DashboardWidget =>
    typeof v === 'string' && (DASHBOARD_WIDGETS as readonly string[]).includes(v);
  const order = [...new Set(Array.isArray(raw.order) ? raw.order.filter(known) : [])];
  for (const w of DASHBOARD_WIDGETS) if (!order.includes(w)) order.push(w);
  const hidden = [...new Set(Array.isArray(raw.hidden) ? raw.hidden.filter(known) : [])];
  return { order, hidden };
}
