/**
 * Applies pending migrations. Run from a developer machine or CI:
 *   npm run db:migrate
 * Uses DATABASE_MIGRATION_URL (Supabase *session* pooler, port 5432), never
 * the transaction pooler used by request handlers.
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

if (existsSync('.env')) process.loadEnvFile('.env');

const url = process.env.DATABASE_MIGRATION_URL;
if (!url) {
  console.error('DATABASE_MIGRATION_URL is not set. See apps/api/.env.example.');
  process.exit(1);
}

const client = postgres(url, { max: 1, onnotice: () => {} });
try {
  await migrate(drizzle({ client }), {
    migrationsFolder: fileURLToPath(new URL('./migrations', import.meta.url)),
  });
  console.log('Migrations applied.');
} finally {
  await client.end();
}
