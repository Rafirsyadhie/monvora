import { z } from 'zod';
import { dashboardLayoutSchema } from './dashboard.js';
import { isValidTimeZone } from './dates.js';
import { FINANCIAL_GOALS, THEME_PREFERENCES } from './enums.js';
import { currencyCode } from './money.js';

/** Number formats offered: dot-grouped (Rp 1.250.000) or comma-grouped (IDR 1,250,000). */
export const NUMBER_LOCALES = ['en-ID', 'en-US'] as const;
export type NumberLocale = (typeof NUMBER_LOCALES)[number];

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter your name.')
  .max(80, 'Use 80 characters or fewer.');

export const timezoneSchema = z
  .string()
  .min(1)
  .max(64)
  .refine(isValidTimeZone, 'Choose a valid time zone.');

export const weekStartSchema = z.union([z.literal(0), z.literal(1)]);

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
  /** The Overview's section order and hidden sections (always complete). */
  dashboard: dashboardLayoutSchema,
});
export type UserPreferences = z.infer<typeof userPreferencesSchema>;

export const meResponseSchema = z.object({
  profile: userProfileSchema,
  preferences: userPreferencesSchema,
  capabilities: z.object({
    /** Base currency is fixed once accounts exist (multi-currency arrives in Phase 3). */
    canChangeBaseCurrency: z.boolean(),
  }),
});
export type MeResponse = z.infer<typeof meResponseSchema>;

/** PATCH /api/me: any subset of profile and preference fields. */
export const updateMeSchema = z
  .object({
    displayName: displayNameSchema,
    baseCurrency: currencyCode,
    numberLocale: z.enum(NUMBER_LOCALES),
    timezone: timezoneSchema,
    weekStartsOn: weekStartSchema,
    theme: z.enum(THEME_PREFERENCES),
    budgetAlertThreshold: z
      .number()
      .int()
      .min(50, 'Use a value from 50 to 100.')
      .max(100, 'Use a value from 50 to 100.'),
    financialGoals: z.array(z.enum(FINANCIAL_GOALS)).max(FINANCIAL_GOALS.length),
    /** null resets the Overview to the default layout. */
    dashboard: dashboardLayoutSchema.nullable(),
  })
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update.');
export type UpdateMeInput = z.infer<typeof updateMeSchema>;
