import { meResponseSchema, type MeResponse } from '@monvora/shared';
import type { AuthContext } from '../../auth/types.js';
import type { AppDatabase } from '../../db/client.js';
import { withUser } from '../../db/rls.js';
import * as repo from './me.repository.js';

/**
 * Returns the signed-in user's profile and preferences, creating defaults on
 * the first request after sign-up.
 */
export async function getMe(db: AppDatabase, auth: AuthContext): Promise<MeResponse> {
  return withUser(db, auth, async (tx) => {
    let row = await repo.findProfileWithPreferences(tx, auth.userId);
    if (!row?.preferences) {
      await repo.createDefaults(tx, auth.userId, { isDemo: auth.isAnonymous });
      row = await repo.findProfileWithPreferences(tx, auth.userId);
    }
    if (!row?.preferences) {
      throw new Error('Profile bootstrap failed');
    }
    return toMeResponse(row.profile, row.preferences);
  });
}

function toMeResponse(profile: repo.ProfileRow, preferences: repo.PreferencesRow): MeResponse {
  // Parsing the outgoing shape guarantees the API contract holds.
  return meResponseSchema.parse({
    profile: {
      id: profile.id,
      displayName: profile.displayName,
      baseCurrency: profile.baseCurrency,
      numberLocale: profile.numberLocale,
      timezone: profile.timezone,
      weekStartsOn: profile.weekStartsOn,
      isDemo: profile.isDemo,
      onboardingCompletedAt: profile.onboardingCompletedAt?.toISOString() ?? null,
    },
    preferences: {
      theme: preferences.theme,
      budgetAlertThreshold: preferences.budgetAlertThreshold,
      financialGoals: preferences.financialGoals,
    },
  });
}
