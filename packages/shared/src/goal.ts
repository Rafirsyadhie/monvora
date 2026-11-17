import { z } from 'zod';
import type { CurrencyCode } from './currency.js';
import { isoDateSchema } from './date-schema.js';
import { positiveAmount } from './money.js';

const name = z
  .string()
  .trim()
  .min(1, 'Give the goal a name.')
  .max(60, 'Use 60 characters or fewer.');
const notes = z.string().trim().max(1000, 'Use 1000 characters or fewer.').nullable().optional();

export const createGoalSchema = z
  .object({
    name,
    targetAmount: positiveAmount,
    targetDate: isoDateSchema.nullable().optional(),
    notes,
    /** Money already set aside when the goal is created. */
    initialAmount: positiveAmount.optional(),
  })
  .strict();
export type CreateGoalInput = z.infer<typeof createGoalSchema>;

export const updateGoalSchema = z
  .object({
    name: name.optional(),
    targetAmount: positiveAmount.optional(),
    targetDate: isoDateSchema.nullable().optional(),
    notes,
    version: z.number().int().positive(),
  })
  .strict();
export type UpdateGoalInput = z.infer<typeof updateGoalSchema>;

/** Set money aside for a goal, or take some back. Nothing moves between accounts. */
export const contributionSchema = z
  .object({
    kind: z.enum(['add', 'withdraw']),
    amount: positiveAmount,
    contributedOn: isoDateSchema,
    note: z.string().trim().max(140, 'Use 140 characters or fewer.').optional(),
  })
  .strict();
export type ContributionInput = z.infer<typeof contributionSchema>;

export type GoalStatus = 'active' | 'achieved' | 'archived';

export interface GoalDto {
  id: string;
  name: string;
  targetAmount: string;
  currency: CurrencyCode;
  targetDate: string | null;
  notes: string | null;
  /** Total set aside: the sum of contributions. */
  allocated: string;
  remaining: string;
  /** allocated ÷ target, 0–1. */
  progress: number;
  monthsLeft: number | null;
  /** To set aside each month to reach the target by its date. */
  monthlyNeeded: string | null;
  overdue: boolean;
  status: GoalStatus;
  achievedAt: string | null;
  archivedAt: string | null;
  contributionCount: number;
  version: number;
  createdAt: string;
}

export interface ContributionDto {
  id: string;
  /** Positive when set aside, negative when taken back. */
  amount: string;
  contributedOn: string;
  note: string | null;
  createdAt: string;
}

export interface GoalDetail extends GoalDto {
  contributions: ContributionDto[];
}

/**
 * Earmarked money is part of what you already have, not extra: these numbers
 * are shown as a breakdown of assets, never added to them.
 */
export interface EarmarkSummary {
  currency: CurrencyCode;
  /** Set aside across active goals. */
  allocated: string;
  /** Asset accounts that count toward totals, in the base currency. */
  available: string;
  /** available − allocated (negative when more is set aside than held). */
  free: string;
  overAllocated: boolean;
}

export interface GoalList {
  goals: GoalDto[];
  earmarks: EarmarkSummary;
  /** Still to save across active goals. */
  remaining: string;
}
