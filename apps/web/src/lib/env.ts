import { z } from 'zod';

/**
 * Browser configuration. Only public values belong here: the Supabase URL,
 * the publishable key (safe to expose; data is protected server-side) and
 * the API base URL. Secrets never reach the web app.
 */
const schema = z.object({
  VITE_SUPABASE_URL: z.url(),
  VITE_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  /** Empty in production: the API is served on the same domain at /api. */
  VITE_API_URL: z.union([z.literal(''), z.url()]).default(''),
});

export interface ClientEnv {
  supabaseUrl: string;
  supabasePublishableKey: string;
  /** API origin, or '' when the API is on the same domain. */
  apiUrl: string;
}

export type EnvResult = { ok: true; env: ClientEnv } | { ok: false; problems: string[] };

let cached: EnvResult | undefined;

export function readClientEnv(source: Record<string, unknown> = import.meta.env): EnvResult {
  if (cached && source === import.meta.env) return cached;
  const parsed = schema.safeParse(source);
  const result: EnvResult = parsed.success
    ? {
        ok: true,
        env: {
          supabaseUrl: parsed.data.VITE_SUPABASE_URL,
          supabasePublishableKey: parsed.data.VITE_SUPABASE_PUBLISHABLE_KEY,
          apiUrl: parsed.data.VITE_API_URL.replace(/\/+$/, ''),
        },
      }
    : { ok: false, problems: parsed.error.issues.map((i) => String(i.path[0])) };
  if (source === import.meta.env) cached = result;
  return result;
}
