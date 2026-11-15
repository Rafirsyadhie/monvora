import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { readClientEnv } from './env';

let client: SupabaseClient | null | undefined;

/**
 * The Supabase client, used for authentication only; all data goes through
 * the Monvora API. Returns null when the app is not configured yet, so pages
 * can explain the setup step instead of crashing.
 */
export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  const result = readClientEnv();
  client = result.ok
    ? createClient(result.env.supabaseUrl, result.env.supabasePublishableKey, {
        auth: {
          flowType: 'pkce',
          persistSession: true,
          autoRefreshToken: true,
          // Email links are handled explicitly by /auth/confirm.
          detectSessionInUrl: false,
          storageKey: 'monvora.auth',
        },
      })
    : null;
  return client;
}

export function requireSupabase(): SupabaseClient {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured. See apps/web/.env.example.');
  return supabase;
}

/** Where email links (confirmation, password reset) send the user back to. */
export function authRedirectUrl(): string {
  return `${window.location.origin}/auth/confirm`;
}
