import { and, count, eq, inArray, lt } from 'drizzle-orm';
import { boolean, pgSchema, timestamp, uuid } from 'drizzle-orm/pg-core';
import type { AppDatabase, AppTransaction } from '../../db/client.js';
import { transactionCategories, userProfiles } from '../../db/schema/index.js';

/**
 * The columns of Supabase's `auth.users` that demo cleanup needs. Declared here,
 * not in the schema folder, so migrations never try to manage Supabase's table.
 */
const auth = pgSchema('auth');
const authUsers = auth.table('users', {
  id: uuid().primaryKey(),
  isAnonymous: boolean('is_anonymous').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }),
});

/** Demo profiles that exist right now, across everyone (server connection, no RLS). */
export async function countDemoProfiles(db: AppDatabase): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(userProfiles)
    .where(eq(userProfiles.isDemo, true));
  return row?.n ?? 0;
}

/** Locks the profile so two requests can't set up the same demo at once. */
export async function lockProfile(tx: AppTransaction, userId: string) {
  const [row] = await tx
    .select({ onboardingCompletedAt: userProfiles.onboardingCompletedAt })
    .from(userProfiles)
    .where(eq(userProfiles.id, userId))
    .for('update');
  return row;
}

export async function categoryIdsByKey(tx: AppTransaction, userId: string) {
  const rows = await tx
    .select({ id: transactionCategories.id, key: transactionCategories.systemKey })
    .from(transactionCategories)
    .where(eq(transactionCategories.userId, userId));
  return new Map(rows.filter((r) => r.key).map((r) => [r.key!, r.id]));
}

/**
 * Anonymous auth users created before `cutoff`, oldest batch first. Deleting
 * the auth user cascades through every Monvora record. Never touches a user
 * who signed up with an email (`is_anonymous` is false for them).
 */
export async function deleteAnonymousUsers(
  db: AppDatabase,
  cutoff: Date,
  limit: number,
): Promise<number> {
  const expired = db
    .select({ id: authUsers.id })
    .from(authUsers)
    .where(and(eq(authUsers.isAnonymous, true), lt(authUsers.createdAt, cutoff)))
    .limit(limit);
  const deleted = await db
    .delete(authUsers)
    .where(and(inArray(authUsers.id, expired), eq(authUsers.isAnonymous, true)))
    .returning({ id: authUsers.id });
  return deleted.length;
}

export async function deleteAnonymousUser(db: AppDatabase, userId: string): Promise<number> {
  const deleted = await db
    .delete(authUsers)
    .where(and(eq(authUsers.id, userId), eq(authUsers.isAnonymous, true)))
    .returning({ id: authUsers.id });
  return deleted.length;
}

/** Demo records left behind if an auth user couldn't be removed (see the service). */
export async function deleteDemoProfiles(
  db: AppDatabase,
  where: { cutoff: Date } | { userId: string },
): Promise<number> {
  const deleted = await db
    .delete(userProfiles)
    .where(
      and(
        eq(userProfiles.isDemo, true),
        'cutoff' in where
          ? lt(userProfiles.createdAt, where.cutoff)
          : eq(userProfiles.id, where.userId),
      ),
    )
    .returning({ id: userProfiles.id });
  return deleted.length;
}
