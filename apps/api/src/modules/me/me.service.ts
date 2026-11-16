import {
  meResponseSchema,
  normalizeDashboard,
  type MeResponse,
  type UpdateMeInput,
} from '@monvora/shared';
import type { AuthContext } from '../../auth/types.js';
import type { AppDatabase, AppTransaction } from '../../db/client.js';
import { withUser } from '../../db/rls.js';
import { AppError } from '../../http/errors.js';
import * as repo from './me.repository.js';

/** Ensures the profile exists and returns the current state. Used inside other services too. */
export async function loadMe(tx: AppTransaction, auth: AuthContext): Promise<MeResponse> {
  let row = await repo.findProfileWithPreferences(tx, auth.userId);
  if (!row?.preferences) {
    await repo.createDefaults(tx, auth.userId, { isDemo: auth.isAnonymous });
    row = await repo.findProfileWithPreferences(tx, auth.userId);
  }
  if (!row?.preferences) throw new Error('Profile bootstrap failed');
  const accounts = await repo.countAccounts(tx, auth.userId);
  return toMeResponse(row.profile, row.preferences, accounts === 0);
}

/** The signed-in user's profile and preferences; creates defaults on first request. */
export async function getMe(db: AppDatabase, auth: AuthContext): Promise<MeResponse> {
  return withUser(db, auth, (tx) => loadMe(tx, auth));
}

export async function updateMe(
  db: AppDatabase,
  auth: AuthContext,
  input: UpdateMeInput,
): Promise<MeResponse> {
  return withUser(db, auth, async (tx) => {
    const current = await loadMe(tx, auth);
    if (
      input.baseCurrency &&
      input.baseCurrency !== current.profile.baseCurrency &&
      !current.capabilities.canChangeBaseCurrency
    ) {
      throw new AppError(
        'CONFLICT',
        'Your base currency can’t change after you’ve added accounts. Multi-currency support arrives in a later update.',
      );
    }
    await repo.updateProfile(tx, auth.userId, {
      ...(input.displayName !== undefined && { displayName: input.displayName }),
      ...(input.baseCurrency !== undefined && { baseCurrency: input.baseCurrency }),
      ...(input.numberLocale !== undefined && { numberLocale: input.numberLocale }),
      ...(input.timezone !== undefined && { timezone: input.timezone }),
      ...(input.weekStartsOn !== undefined && { weekStartsOn: input.weekStartsOn }),
    });
    await repo.updatePreferences(tx, auth.userId, {
      ...(input.theme !== undefined && { theme: input.theme }),
      ...(input.budgetAlertThreshold !== undefined && {
        budgetAlertThreshold: input.budgetAlertThreshold,
      }),
      ...(input.financialGoals !== undefined && { financialGoals: input.financialGoals }),
      ...(input.dashboard !== undefined && { dashboard: input.dashboard }),
    });
    return loadMe(tx, auth);
  });
}

function toMeResponse(
  profile: repo.ProfileRow,
  preferences: repo.PreferencesRow,
  canChangeBaseCurrency: boolean,
): MeResponse {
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
      dashboard: normalizeDashboard(preferences.dashboard),
    },
    capabilities: { canChangeBaseCurrency },
  });
}
