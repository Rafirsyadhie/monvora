import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  pgPolicy,
  primaryKey,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { authenticatedRole } from 'drizzle-orm/supabase';
import { app, currencyCode, currencyFormatCheck, fxRate, fxSource } from './_common.js';

/**
 * ECB reference rates, as published: 1 EUR = `rate` units of `quote` on
 * `rate_date` (an ECB publication day). Cross rates (e.g. USD → IDR) are
 * derived from two of these at conversion time. Reference data shared by all
 * users; only the server writes it (users can read, never write).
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
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('exchange_rates_unique_key').on(
      t.source,
      t.baseCurrency,
      t.quoteCurrency,
      t.rateDate,
    ),
    index('exchange_rates_lookup_idx').on(t.baseCurrency, t.quoteCurrency, t.rateDate.desc()),
    check('exchange_rates_rate_positive', sql`${t.rate} > 0`),
    check('exchange_rates_distinct_pair', sql`${t.baseCurrency} <> ${t.quoteCurrency}`),
    check('exchange_rates_ecb_only', sql`${t.source} = 'ecb' and ${t.baseCurrency} = 'EUR'`),
    check('exchange_rates_base_format', currencyFormatCheck(t.baseCurrency)),
    check('exchange_rates_quote_format', currencyFormatCheck(t.quoteCurrency)),
    pgPolicy('read_reference', { for: 'select', to: authenticatedRole, using: sql`true` }),
  ],
);

/**
 * Cache of "which ECB publication applies to this calendar day". A past day
 * never changes (`final`); today's answer is refreshed at most hourly, since
 * the ECB publishes around 16:00 CET. Server-only: RLS on, no user policies.
 */
export const exchangeRateDays = app
  .table(
    'exchange_rate_days',
    {
      day: date({ mode: 'string' }).notNull(),
      effectiveDate: date({ mode: 'string' }).notNull(),
      final: boolean().notNull(),
      fetchedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [
      primaryKey({ columns: [t.day] }),
      check('exchange_rate_days_not_after_day', sql`${t.effectiveDate} <= ${t.day}`),
    ],
  )
  .enableRLS();
