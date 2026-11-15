import { sql } from 'drizzle-orm';
import { check, date, index, pgPolicy, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { authenticatedRole, authUid } from 'drizzle-orm/supabase';
import { NIL_UUID, app, currencyCode, currencyFormatCheck, fxRate, fxSource } from './_common.js';
import { userProfiles } from './profiles.js';

/**
 * Conversion rates: 1 unit of `base` = `rate` units of `quote` on `rateDate`.
 * Reference rates (ECB) are global (`user_id` null) and written only by the
 * server. Manual rates belong to the user who entered them.
 */
export const exchangeRates = app.table(
  'exchange_rates',
  {
    id: uuid().primaryKey().defaultRandom(),
    baseCurrency: currencyCode().notNull(),
    quoteCurrency: currencyCode().notNull(),
    rate: fxRate().notNull(),
    rateDate: date({ mode: 'string' }).notNull(),
    source: fxSource().notNull(),
    userId: uuid().references(() => userProfiles.id, { onDelete: 'cascade' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('exchange_rates_unique_key').on(
      t.source,
      t.baseCurrency,
      t.quoteCurrency,
      t.rateDate,
      sql`coalesce(${t.userId}, ${NIL_UUID})`,
    ),
    index('exchange_rates_lookup_idx').on(t.baseCurrency, t.quoteCurrency, t.rateDate.desc()),
    check('exchange_rates_rate_positive', sql`${t.rate} > 0`),
    check('exchange_rates_distinct_pair', sql`${t.baseCurrency} <> ${t.quoteCurrency}`),
    check('exchange_rates_no_identity', sql`${t.source} <> 'identity'`),
    check('exchange_rates_manual_owned', sql`(${t.source} = 'manual') = (${t.userId} is not null)`),
    check('exchange_rates_base_format', currencyFormatCheck(t.baseCurrency)),
    check('exchange_rates_quote_format', currencyFormatCheck(t.quoteCurrency)),

    pgPolicy('read_reference_and_own', {
      for: 'select',
      to: authenticatedRole,
      using: sql`${t.userId} is null or ${t.userId} = ${authUid}`,
    }),
    pgPolicy('insert_own_manual', {
      for: 'insert',
      to: authenticatedRole,
      withCheck: sql`${t.userId} = ${authUid} and ${t.source} = 'manual'`,
    }),
    pgPolicy('update_own_manual', {
      for: 'update',
      to: authenticatedRole,
      using: sql`${t.userId} = ${authUid}`,
      withCheck: sql`${t.userId} = ${authUid} and ${t.source} = 'manual'`,
    }),
    pgPolicy('delete_own_manual', {
      for: 'delete',
      to: authenticatedRole,
      using: sql`${t.userId} = ${authUid}`,
    }),
  ],
);
