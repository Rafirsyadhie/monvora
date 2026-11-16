/**
 * Domain enums shared by the database schema (pgEnum), API validation and UI.
 * Changing a value here requires a database migration.
 */

export const ACCOUNT_KINDS = [
  'cash',
  'bank',
  'savings',
  'e_wallet',
  'investment',
  'credit_card',
  'paylater',
  'loan',
  'other_asset',
  'other_liability',
] as const;
export type AccountKind = (typeof ACCOUNT_KINDS)[number];

/** Liability accounts carry negative balances: the amount the user owes. */
export const LIABILITY_ACCOUNT_KINDS = [
  'credit_card',
  'paylater',
  'loan',
  'other_liability',
] as const satisfies readonly AccountKind[];

export type AccountClass = 'asset' | 'liability';

export function accountClassOf(kind: AccountKind): AccountClass {
  return (LIABILITY_ACCOUNT_KINDS as readonly AccountKind[]).includes(kind) ? 'liability' : 'asset';
}

export const TRANSACTION_TYPES = ['income', 'expense', 'transfer'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const CATEGORY_KINDS = ['income', 'expense'] as const;
export type CategoryKind = (typeof CATEGORY_KINDS)[number];

/**
 * Where a conversion rate came from.
 * `identity` means no conversion was needed (same currency, rate 1).
 */
/**
 * How a budget repeats: calendar weeks (from the user's week start), months or
 * years, or one custom date range that doesn't repeat.
 */
export const BUDGET_PERIODS = ['week', 'month', 'year', 'custom'] as const;
export type BudgetPeriod = (typeof BUDGET_PERIODS)[number];

/** How often a recurring transaction repeats; combined with an interval ("every 2 weeks"). */
export const RECURRENCE_FREQUENCIES = ['daily', 'weekly', 'monthly', 'yearly'] as const;
export type RecurrenceFrequency = (typeof RECURRENCE_FREQUENCIES)[number];

/** active: runs on schedule · paused: skipped until resumed · ended: past its end date or stopped. */
export const RECURRING_STATUSES = ['active', 'paused', 'ended'] as const;
export type RecurringStatus = (typeof RECURRING_STATUSES)[number];

/**
 * One scheduled date of a rule. posted: the transaction exists · pending: waits
 * for "Confirm first" · skipped: deliberately not posted · failed: couldn't be
 * posted (e.g. the account was archived), with the reason kept.
 */
export const OCCURRENCE_STATUSES = ['posted', 'pending', 'skipped', 'failed'] as const;
export type OccurrenceStatus = (typeof OCCURRENCE_STATUSES)[number];

/**
 * Where a conversion came from: none needed (same currency), or the European
 * Central Bank's reference rates via Frankfurter. Rates are automatic only;
 * there is no manual entry or override.
 */
export const FX_SOURCES = ['identity', 'ecb'] as const;
export type FxSource = (typeof FX_SOURCES)[number];

export const THEME_PREFERENCES = ['system', 'light', 'dark'] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];

export const FINANCIAL_GOALS = [
  'track_spending',
  'plan_budget',
  'build_emergency_fund',
  'save_for_goal',
  'pay_off_debt',
  'grow_net_worth',
] as const;
export type FinancialGoal = (typeof FINANCIAL_GOALS)[number];
