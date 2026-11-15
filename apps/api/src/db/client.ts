import { drizzle } from 'drizzle-orm/postgres-js';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import postgres from 'postgres';
import * as schema from './schema/index.js';

/** Driver-agnostic database type (postgres.js in production, PGlite in tests). */
export type AppDatabase = PgDatabase<PgQueryResultHKT, typeof schema>;
export type AppTransaction = Parameters<Parameters<AppDatabase['transaction']>[0]>[0];

let cached: { url: string; db: AppDatabase } | undefined;

/**
 * Pooled connection for request handlers, reused across warm invocations.
 * Supavisor's transaction mode (port 6543) does not support prepared
 * statements, so they are disabled.
 */
export function getDb(databaseUrl: string): AppDatabase {
  if (cached?.url === databaseUrl) return cached.db;
  const client = postgres(databaseUrl, {
    prepare: false,
    max: 3,
    idle_timeout: 20,
    connect_timeout: 10,
  });
  const db = drizzle({ client, schema, casing: 'snake_case' });
  cached = { url: databaseUrl, db };
  return db;
}
