import { sql, type SQL } from 'drizzle-orm';
import {
  char,
  integer,
  numeric,
  pgPolicy,
  pgSchema,
  timestamp,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { authenticatedRole, authUid } from 'drizzle-orm/supabase';
import {
  ACCOUNT_KINDS,
  BUDGET_PERIODS,
  CATEGORY_KINDS,
  THEME_PREFERENCES,
  TRANSACTION_TYPES,
} from '@monvora/shared';

/**
 * All Monvora tables live in the private `app` schema. It is not listed in
 * Supabase's exposed Data API schemas, so the public (publishable) key cannot
 * reach these tables at all; only the API server can.
 */
export const app = pgSchema('app');

export const accountKind = app.enum('account_kind', ACCOUNT_KINDS);
export const transactionType = app.enum('transaction_type', TRANSACTION_TYPES);
export const categoryKind = app.enum('category_kind', CATEGORY_KINDS);
/**
 * The database type still lists 'manual' from Phase 1: Postgres can't drop an
 * enum value without rebuilding every constraint that uses it. CHECK
 * constraints refuse it on every table, so it can never be stored.
 */
export const fxSource = app.enum('fx_source', ['identity', 'ecb', 'manual']);
export const themePreference = app.enum('theme_preference', THEME_PREFERENCES);
export const budgetPeriod = app.enum('budget_period', BUDGET_PERIODS);

/** Every money column: exact decimal, 15 integer + 4 fractional digits. */
export const money = () => numeric({ precision: 19, scale: 4 });
/** Conversion rates need more fractional precision than amounts. */
export const fxRate = () => numeric({ precision: 20, scale: 10 });
/** ISO 4217 code. Membership is validated by the API; format by a CHECK. */
export const currencyCode = () => char({ length: 3 });

export const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/** Optimistic-locking counter: updates must name the version they read. */
export const version = () => integer().notNull().default(1);

/** Sentinel used where a nullable column takes part in a uniqueness rule. */
export const NIL_UUID = sql`'00000000-0000-0000-0000-000000000000'::uuid`;

export function currencyFormatCheck(column: AnyPgColumn): SQL {
  return sql`${column} ~ '^[A-Z]{3}$'`;
}

/**
 * Row-level security: a signed-in user can only see and change rows they own.
 * Defense in depth: the API also filters every query by user id.
 */
export function ownerPolicy(ownerColumn: AnyPgColumn) {
  return pgPolicy('owner_all', {
    for: 'all',
    to: authenticatedRole,
    using: sql`${ownerColumn} = ${authUid}`,
    withCheck: sql`${ownerColumn} = ${authUid}`,
  });
}
