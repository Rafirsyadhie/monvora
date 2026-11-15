import { z } from 'zod';

const csv = z
  .string()
  .default('')
  .transform((v) =>
    v
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /** Supavisor transaction-pooler URL (port 6543). Used by request handlers. */
  DATABASE_URL: z.url(),
  /** https://<project-ref>.supabase.co */
  SUPABASE_URL: z.url(),
  /** Exact origins allowed to call the API, comma-separated. */
  CORS_ORIGINS: csv,
  /** Shared secret Vercel Cron sends as a Bearer token. */
  CRON_SECRET: z.string().min(32).optional(),
});

export type Env = z.infer<typeof envSchema>;

/** Parses and validates the environment once. Fails fast with readable errors. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${issues.join('\n')}`);
  }
  return parsed.data;
}
