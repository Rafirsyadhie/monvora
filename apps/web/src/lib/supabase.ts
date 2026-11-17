import { AuthClient, type GoTrueClient } from '@supabase/auth-js';
import { readClientEnv } from './env';

/**
 * Supabase, for authentication only: all data goes through the Monvora API.
 * Built from @supabase/auth-js directly, set up the way supabase-js sets up
 * its `auth` client, without the database, storage and realtime clients the
 * app never uses (about a third of the first download).
 */
export interface SupabaseAuth {
  auth: GoTrueClient;
}

let client: SupabaseAuth | null | undefined;

/** Returns null when the app is not configured yet, so pages can explain the setup step. */
export function getSupabase(): SupabaseAuth | null {
  if (client !== undefined) return client;
  const result = readClientEnv();
  if (!result.ok) {
    client = null;
    return client;
  }
  const { supabaseUrl, supabasePublishableKey: key } = result.env;
  client = {
    auth: new AuthClient({
      url: new URL('auth/v1', supabaseUrl.endsWith('/') ? supabaseUrl : `${supabaseUrl}/`).href,
      headers: { Authorization: `Bearer ${key}`, apikey: key, 'X-Client-Info': 'monvora-web' },
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      // Email links are handled explicitly by /auth/confirm.
      detectSessionInUrl: false,
      storageKey: 'monvora.auth',
    }),
  };
  return client;
}

export function requireSupabase(): SupabaseAuth {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase is not configured. See apps/web/.env.example.');
  return supabase;
}

/** Where email links (confirmation, password reset) send the user back to. */
export function authRedirectUrl(): string {
  return `${window.location.origin}/auth/confirm`;
}
