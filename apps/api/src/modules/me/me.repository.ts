import { count, eq } from 'drizzle-orm';
import type { AppTransaction } from '../../db/client.js';
import { financialAccounts, userPreferences, userProfiles } from '../../db/schema/index.js';

export type ProfileRow = typeof userProfiles.$inferSelect;
export type PreferencesRow = typeof userPreferences.$inferSelect;

export async function findProfileWithPreferences(
  tx: AppTransaction,
  userId: string,
): Promise<{ profile: ProfileRow; preferences: PreferencesRow | null } | undefined> {
  const [row] = await tx
    .select({ profile: userProfiles, preferences: userPreferences })
    .from(userProfiles)
    .leftJoin(userPreferences, eq(userPreferences.userId, userProfiles.id))
    .where(eq(userProfiles.id, userId))
    .limit(1);
  return row;
}

/** Idempotent: safe to call on every sign-in, including concurrent first requests. */
export async function createDefaults(
  tx: AppTransaction,
  userId: string,
  options: { isDemo: boolean },
): Promise<void> {
  await tx
    .insert(userProfiles)
    .values({ id: userId, isDemo: options.isDemo })
    .onConflictDoNothing();
  await tx.insert(userPreferences).values({ userId }).onConflictDoNothing();
}

export async function countAccounts(tx: AppTransaction, userId: string): Promise<number> {
  const [row] = await tx
    .select({ n: count() })
    .from(financialAccounts)
    .where(eq(financialAccounts.userId, userId));
  return row?.n ?? 0;
}

export async function updateProfile(
  tx: AppTransaction,
  userId: string,
  patch: Partial<
    Pick<
      ProfileRow,
      | 'displayName'
      | 'baseCurrency'
      | 'numberLocale'
      | 'timezone'
      | 'weekStartsOn'
      | 'onboardingCompletedAt'
    >
  >,
): Promise<void> {
  if (Object.keys(patch).length === 0) return;
  await tx.update(userProfiles).set(patch).where(eq(userProfiles.id, userId));
}

export async function updatePreferences(
  tx: AppTransaction,
  userId: string,
  patch: Partial<Pick<PreferencesRow, 'theme' | 'budgetAlertThreshold' | 'financialGoals'>>,
): Promise<void> {
  if (Object.keys(patch).length === 0) return;
  await tx.update(userPreferences).set(patch).where(eq(userPreferences.userId, userId));
}
