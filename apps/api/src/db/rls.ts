import { sql } from 'drizzle-orm';
import type { AuthContext } from '../auth/types.js';
import type { AppDatabase, AppTransaction } from './client.js';

/**
 * Runs `fn` in a transaction as the signed-in user: the connection switches to
 * Supabase's `authenticated` role with the user's id in the JWT claims, so
 * row-level security policies apply to every query inside. Repositories still
 * filter by user id explicitly; RLS catches anything that slips through.
 */
export async function withUser<T>(
  db: AppDatabase,
  auth: AuthContext,
  fn: (tx: AppTransaction) => Promise<T>,
): Promise<T> {
  const claims = JSON.stringify({ sub: auth.userId, role: 'authenticated' });
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('request.jwt.claims', ${claims}, true), set_config('role', 'authenticated', true)`,
    );
    return fn(tx);
  });
}
