/**
 * Browser configuration. Only public values belong here: the Supabase URL,
 * the publishable key (safe to expose; data is protected server-side) and
 * the API base URL. Secrets never reach the web app.
 *
 * Checked by hand rather than with zod: this runs on every page load, and
 * keeping zod out of the first download makes the landing page faster.
 */
export interface ClientEnv {
  supabaseUrl: string;
  supabasePublishableKey: string;
  /** API origin, or '' when the API is on the same domain. */
  apiUrl: string;
}

export type EnvResult = { ok: true; env: ClientEnv } | { ok: false; problems: string[] };

function isUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

let cached: EnvResult | undefined;

export function readClientEnv(source: Record<string, unknown> = import.meta.env): EnvResult {
  if (cached && source === import.meta.env) return cached;
  const supabaseUrl = source.VITE_SUPABASE_URL;
  const key = source.VITE_SUPABASE_PUBLISHABLE_KEY;
  /** Empty in production: the API is served on the same domain at /api. */
  const apiUrl = source.VITE_API_URL ?? '';

  const problems: string[] = [];
  if (!isUrl(supabaseUrl)) problems.push('VITE_SUPABASE_URL');
  if (typeof key !== 'string' || key.length < 20) problems.push('VITE_SUPABASE_PUBLISHABLE_KEY');
  if (apiUrl !== '' && !isUrl(apiUrl)) problems.push('VITE_API_URL');

  const result: EnvResult = problems.length
    ? { ok: false, problems }
    : {
        ok: true,
        env: {
          supabaseUrl: supabaseUrl as string,
          supabasePublishableKey: key as string,
          apiUrl: (apiUrl as string).replace(/\/+$/, ''),
        },
      };
  if (source === import.meta.env) cached = result;
  return result;
}
