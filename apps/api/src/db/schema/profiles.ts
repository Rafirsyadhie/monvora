import { sql } from 'drizzle-orm';
import { boolean, check, jsonb, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import type { DashboardLayout } from '@monvora/shared';
import { authUsers } from 'drizzle-orm/supabase';
import {
  app,
  currencyCode,
  currencyFormatCheck,
  ownerPolicy,
  themePreference,
  timestamps,
} from './_common.js';

/**
 * One row per Supabase Auth user. `auth.users` is the identity table;
 * deleting the auth user cascades through every Monvora record.
 */
export const userProfiles = app.table(
  'user_profiles',
  {
    id: uuid()
      .primaryKey()
      .references(() => authUsers.id, { onDelete: 'cascade' }),
    displayName: text(),
    baseCurrency: currencyCode().notNull().default('IDR'),
    numberLocale: text().notNull().default('en-ID'),
    timezone: text().notNull().default('Asia/Jakarta'),
    weekStartsOn: smallint().notNull().default(1),
    /** Anonymous "Try the demo" sandbox. Never mixed with real accounts. */
    isDemo: boolean().notNull().default(false),
    onboardingCompletedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    check('user_profiles_display_name_length', sql`char_length(${t.displayName}) between 1 and 80`),
    check('user_profiles_week_starts_on_range', sql`${t.weekStartsOn} between 0 and 6`),
    check('user_profiles_base_currency_format', currencyFormatCheck(t.baseCurrency)),
    ownerPolicy(t.id),
  ],
);

export const userPreferences = app.table(
  'user_preferences',
  {
    userId: uuid()
      .primaryKey()
      .references(() => userProfiles.id, { onDelete: 'cascade' }),
    theme: themePreference().notNull().default('system'),
    /** Percent of a budget at which the user is warned. */
    budgetAlertThreshold: smallint().notNull().default(80),
    financialGoals: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** The Overview layout (validated by dashboardLayoutSchema); null = default. */
    dashboard: jsonb().$type<DashboardLayout>(),
    ...timestamps,
  },
  (t) => [
    check(
      'user_preferences_alert_threshold_range',
      sql`${t.budgetAlertThreshold} between 1 and 100`,
    ),
    ownerPolicy(t.userId),
  ],
);
