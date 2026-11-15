import { z } from 'zod';
import { createAccountSchema } from './account.js';
import type { CategoryKind } from './enums.js';
import { FINANCIAL_GOALS } from './enums.js';
import { currencyCode } from './money.js';
import { NUMBER_LOCALES, displayNameSchema, timezoneSchema, weekStartSchema } from './profile.js';

export const completeOnboardingSchema = z
  .object({
    displayName: displayNameSchema,
    baseCurrency: currencyCode,
    numberLocale: z.enum(NUMBER_LOCALES),
    timezone: timezoneSchema,
    weekStartsOn: weekStartSchema,
    financialGoals: z.array(z.enum(FINANCIAL_GOALS)).max(FINANCIAL_GOALS.length),
    firstAccount: createAccountSchema.omit({ currency: true }),
  })
  .strict();
export type CompleteOnboardingInput = z.infer<typeof completeOnboardingSchema>;

export const FINANCIAL_GOAL_LABELS: Record<(typeof FINANCIAL_GOALS)[number], string> = {
  track_spending: 'See where my money goes',
  plan_budget: 'Plan a monthly budget',
  build_emergency_fund: 'Build an emergency fund',
  save_for_goal: 'Save for something specific',
  pay_off_debt: 'Pay off debt',
  grow_net_worth: 'Grow my net worth',
};

/** Categories every new user starts with. Renamable and archivable. */
export const DEFAULT_CATEGORIES: readonly { key: string; name: string; kind: CategoryKind }[] = [
  { key: 'salary', name: 'Salary', kind: 'income' },
  { key: 'freelance', name: 'Freelance', kind: 'income' },
  { key: 'business', name: 'Business income', kind: 'income' },
  { key: 'investment_income', name: 'Investment income', kind: 'income' },
  { key: 'gifts_received', name: 'Gifts received', kind: 'income' },
  { key: 'other_income', name: 'Other income', kind: 'income' },
  { key: 'groceries', name: 'Groceries', kind: 'expense' },
  { key: 'eating_out', name: 'Eating out', kind: 'expense' },
  { key: 'transport', name: 'Transport', kind: 'expense' },
  { key: 'housing', name: 'Housing', kind: 'expense' },
  { key: 'utilities', name: 'Utilities', kind: 'expense' },
  { key: 'subscriptions', name: 'Bills & subscriptions', kind: 'expense' },
  { key: 'health', name: 'Health', kind: 'expense' },
  { key: 'shopping', name: 'Shopping', kind: 'expense' },
  { key: 'entertainment', name: 'Entertainment', kind: 'expense' },
  { key: 'education', name: 'Education', kind: 'expense' },
  { key: 'personal_care', name: 'Personal care', kind: 'expense' },
  { key: 'family', name: 'Family', kind: 'expense' },
  { key: 'gifts_donations', name: 'Gifts & donations', kind: 'expense' },
  { key: 'travel', name: 'Travel', kind: 'expense' },
  { key: 'fees', name: 'Fees & charges', kind: 'expense' },
  { key: 'interest', name: 'Interest', kind: 'expense' },
  { key: 'other_expense', name: 'Other expenses', kind: 'expense' },
];
