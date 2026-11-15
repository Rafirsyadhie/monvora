import { defineConfig } from 'drizzle-kit';

/**
 * Migrations are generated offline (`npm run db:generate`) and applied with
 * `npm run db:migrate` from a developer machine or CI, never from a
 * serverless request.
 */
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema/index.ts',
  out: './src/db/migrations',
  casing: 'snake_case',
  // Only manage Monvora's private schema. Supabase owns `auth`, `public`, etc.
  schemaFilter: ['app'],
  // Supabase roles (`authenticated`, `anon`, …) already exist; never create them.
  entities: { roles: { provider: 'supabase' } },
  dbCredentials: {
    url: process.env.DATABASE_MIGRATION_URL ?? '',
  },
  strict: true,
  verbose: true,
});
