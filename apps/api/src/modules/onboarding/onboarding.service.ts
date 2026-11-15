import { todayIn, type CompleteOnboardingInput, type MeResponse } from '@monvora/shared';
import type { AuthContext } from '../../auth/types.js';
import type { AppDatabase } from '../../db/client.js';
import { withUser } from '../../db/rls.js';
import { withUniqueGuard } from '../../http/db-errors.js';
import { AppError } from '../../http/errors.js';
import { insertAccount } from '../accounts/accounts.repository.js';
import { insertDefaultCategories } from '../categories/categories.repository.js';
import * as meRepo from '../me/me.repository.js';
import { loadMe } from '../me/me.service.js';

/**
 * Finishes setup in one transaction: profile, preferences, default
 * categories and the first account. Either all of it happens or none of it.
 */
export async function completeOnboarding(
  db: AppDatabase,
  auth: AuthContext,
  input: CompleteOnboardingInput,
): Promise<{ me: MeResponse; accountId: string }> {
  return withUser(db, auth, async (tx) => {
    const current = await loadMe(tx, auth);
    if (current.profile.onboardingCompletedAt) {
      throw new AppError('CONFLICT', 'Setup is already complete.');
    }

    await meRepo.updateProfile(tx, auth.userId, {
      displayName: input.displayName,
      baseCurrency: input.baseCurrency,
      numberLocale: input.numberLocale,
      timezone: input.timezone,
      weekStartsOn: input.weekStartsOn,
    });
    await meRepo.updatePreferences(tx, auth.userId, { financialGoals: input.financialGoals });
    await insertDefaultCategories(tx, auth.userId);

    const account = await withUniqueGuard(
      () =>
        insertAccount(tx, {
          userId: auth.userId,
          name: input.firstAccount.name,
          kind: input.firstAccount.kind,
          currency: input.baseCurrency,
          openingBalance: input.firstAccount.openingBalance,
          openingDate: input.firstAccount.openingDate ?? todayIn(input.timezone),
          institution: input.firstAccount.institution ?? null,
          includeInNetWorth: input.firstAccount.includeInNetWorth ?? true,
        }),
      'firstAccount.name',
      'You already have an account with this name.',
    );

    await meRepo.updateProfile(tx, auth.userId, { onboardingCompletedAt: new Date() });
    return { me: await loadMe(tx, auth), accountId: account.id };
  });
}
