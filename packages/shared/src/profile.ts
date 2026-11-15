import { z } from 'zod';
import { FINANCIAL_GOALS, THEME_PREFERENCES } from './enums.js';
import { currencyCode } from './money.js';

export const userProfileSchema = z.object({
  id: z.uuid(),
  displayName: z.string().nullable(),
  baseCurrency: currencyCode,
  numberLocale: z.string(),
  timezone: z.string(),
  weekStartsOn: z.number().int().min(0).max(6),
  isDemo: z.boolean(),
  onboardingCompletedAt: z.iso.datetime({ offset: true }).nullable(),
});
export type UserProfile = z.infer<typeof userProfileSchema>;

export const userPreferencesSchema = z.object({
  theme: z.enum(THEME_PREFERENCES),
  budgetAlertThreshold: z.number().int().min(1).max(100),
  financialGoals: z.array(z.enum(FINANCIAL_GOALS)),
});
export type UserPreferences = z.infer<typeof userPreferencesSchema>;

export const meResponseSchema = z.object({
  profile: userProfileSchema,
  preferences: userPreferencesSchema,
});
export type MeResponse = z.infer<typeof meResponseSchema>;
