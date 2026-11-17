import { sql } from 'drizzle-orm';
import { check, integer, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';
import { app } from './_common.js';

/**
 * Fixed-window counters for limits that must hold across serverless
 * instances (e.g. demos started per network per hour). `key` is an HMAC of
 * the client's address, never the address itself; rows older than a day are
 * deleted by the daily job. Server-only: RLS on, no user policies.
 */
export const rateLimits = app
  .table(
    'rate_limits',
    {
      bucket: text().notNull(),
      key: text().notNull(),
      windowStart: timestamp({ withTimezone: true }).notNull(),
      hits: integer().notNull().default(1),
    },
    (t) => [
      primaryKey({ columns: [t.bucket, t.key, t.windowStart] }),
      check('rate_limits_hits_positive', sql`${t.hits} > 0`),
      check('rate_limits_key_is_hmac', sql`${t.key} ~ '^[0-9a-f]{64}$'`),
    ],
  )
  .enableRLS();
