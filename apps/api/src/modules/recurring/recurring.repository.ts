import { and, asc, desc, eq, inArray, lte, max, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { AppDatabase, AppTransaction } from '../../db/client.js';
import {
  financialAccounts,
  recurringOccurrences,
  recurringRules,
  transactionCategories,
  userProfiles,
} from '../../db/schema/index.js';

export type RuleRow = typeof recurringRules.$inferSelect;
export type NewRule = typeof recurringRules.$inferInsert;
export type OccurrenceRow = typeof recurringOccurrences.$inferSelect;

const counterAccounts = alias(financialAccounts, 'counter_account');
const parentCategories = alias(transactionCategories, 'parent_category');

export interface JoinedRule {
  r: RuleRow;
  accountName: string;
  accountKind: (typeof financialAccounts.$inferSelect)['kind'];
  counterName: string | null;
  counterKind: (typeof financialAccounts.$inferSelect)['kind'] | null;
  categoryName: string | null;
  categoryArchivedAt: Date | null;
  parentName: string | null;
}

function joinedRules(tx: AppTransaction) {
  return tx
    .select({
      r: recurringRules,
      accountName: financialAccounts.name,
      accountKind: financialAccounts.kind,
      counterName: counterAccounts.name,
      counterKind: counterAccounts.kind,
      categoryName: transactionCategories.name,
      categoryArchivedAt: transactionCategories.archivedAt,
      parentName: parentCategories.name,
    })
    .from(recurringRules)
    .innerJoin(financialAccounts, eq(financialAccounts.id, recurringRules.accountId))
    .leftJoin(counterAccounts, eq(counterAccounts.id, recurringRules.counterAccountId))
    .leftJoin(transactionCategories, eq(transactionCategories.id, recurringRules.categoryId))
    .leftJoin(parentCategories, eq(parentCategories.id, transactionCategories.parentId));
}

export async function listRules(tx: AppTransaction, userId: string): Promise<JoinedRule[]> {
  return joinedRules(tx)
    .where(eq(recurringRules.userId, userId))
    .orderBy(
      asc(recurringRules.status),
      asc(recurringRules.nextDate),
      asc(recurringRules.createdAt),
    );
}

export async function findRule(tx: AppTransaction, userId: string, id: string) {
  const [row] = await joinedRules(tx).where(
    and(eq(recurringRules.userId, userId), eq(recurringRules.id, id)),
  );
  return row;
}

/** Active rules with a date due on or before `today` (optionally one rule). */
export async function dueRules(tx: AppTransaction, userId: string, today: string, ruleId?: string) {
  return tx
    .select()
    .from(recurringRules)
    .where(
      and(
        eq(recurringRules.userId, userId),
        eq(recurringRules.status, 'active'),
        lte(recurringRules.nextDate, today),
        ruleId ? eq(recurringRules.id, ruleId) : undefined,
      ),
    )
    .orderBy(asc(recurringRules.nextDate));
}

export async function insertRule(tx: AppTransaction, values: NewRule) {
  const [row] = await tx.insert(recurringRules).values(values).returning();
  if (!row) throw new Error('Rule insert returned no row');
  return row;
}

export async function updateRule(
  tx: AppTransaction,
  userId: string,
  id: string,
  version: number,
  values: Partial<NewRule>,
) {
  const [row] = await tx
    .update(recurringRules)
    .set({ ...values, version: sql`${recurringRules.version} + 1` })
    .where(
      and(
        eq(recurringRules.userId, userId),
        eq(recurringRules.id, id),
        eq(recurringRules.version, version),
      ),
    )
    .returning();
  return row;
}

/**
 * Moves a rule's next date forward after a run. Only moves it forward, so two
 * overlapping runs (cron and catch-up) can't move it back. No version bump:
 * this is bookkeeping, not an edit.
 */
export async function advanceRule(
  tx: AppTransaction,
  userId: string,
  id: string,
  from: string,
  next: string | null,
) {
  await tx
    .update(recurringRules)
    .set(next ? { nextDate: next } : { nextDate: null, status: 'ended' })
    .where(
      and(
        eq(recurringRules.userId, userId),
        eq(recurringRules.id, id),
        eq(recurringRules.status, 'active'),
        eq(recurringRules.nextDate, from),
      ),
    );
}

export async function deleteRule(tx: AppTransaction, userId: string, id: string) {
  const rows = await tx
    .delete(recurringRules)
    .where(and(eq(recurringRules.userId, userId), eq(recurringRules.id, id)))
    .returning({ id: recurringRules.id });
  return rows.length;
}

/**
 * Claims a date for a rule. Returns null when the date was already handled:
 * the unique (rule, date) key makes every run idempotent.
 */
export async function claimOccurrence(
  tx: AppTransaction,
  values: { userId: string; ruleId: string; occurrenceDate: string; status: 'posted' | 'pending' },
) {
  const [row] = await tx
    .insert(recurringOccurrences)
    .values(values)
    .onConflictDoNothing({
      target: [recurringOccurrences.ruleId, recurringOccurrences.occurrenceDate],
    })
    .returning();
  return row ?? null;
}

export async function resolveOccurrence(
  tx: AppTransaction,
  id: string,
  values: Partial<Pick<OccurrenceRow, 'status' | 'transactionId' | 'reason'>>,
) {
  await tx
    .update(recurringOccurrences)
    .set({ ...values, resolvedAt: new Date() })
    .where(eq(recurringOccurrences.id, id));
}

/** Takes a pending or failed occurrence for confirming, skipping or retrying; null if it's no longer open. */
export async function takeOpenOccurrence(tx: AppTransaction, userId: string, id: string) {
  const [row] = await tx
    .select()
    .from(recurringOccurrences)
    .where(
      and(
        eq(recurringOccurrences.userId, userId),
        eq(recurringOccurrences.id, id),
        inArray(recurringOccurrences.status, ['pending', 'failed']),
      ),
    )
    .for('update');
  return row ?? null;
}

export async function findOccurrence(tx: AppTransaction, userId: string, id: string) {
  const [row] = await tx
    .select()
    .from(recurringOccurrences)
    .where(and(eq(recurringOccurrences.userId, userId), eq(recurringOccurrences.id, id)));
  return row;
}

export async function occurrencesFor(
  tx: AppTransaction,
  userId: string,
  ruleId: string,
  limit = 50,
) {
  return tx
    .select()
    .from(recurringOccurrences)
    .where(and(eq(recurringOccurrences.userId, userId), eq(recurringOccurrences.ruleId, ruleId)))
    .orderBy(desc(recurringOccurrences.occurrenceDate))
    .limit(limit);
}

/** Pending and failed occurrences across the user's rules. */
export async function openOccurrences(tx: AppTransaction, userId: string) {
  return tx
    .select()
    .from(recurringOccurrences)
    .where(
      and(
        eq(recurringOccurrences.userId, userId),
        or(eq(recurringOccurrences.status, 'pending'), eq(recurringOccurrences.status, 'failed')),
      ),
    )
    .orderBy(asc(recurringOccurrences.occurrenceDate))
    .limit(200);
}

/** The latest date already handled for a rule (any status). */
export async function lastHandledDate(tx: AppTransaction, userId: string, ruleId: string) {
  const [row] = await tx
    .select({ last: max(recurringOccurrences.occurrenceDate) })
    .from(recurringOccurrences)
    .where(and(eq(recurringOccurrences.userId, userId), eq(recurringOccurrences.ruleId, ruleId)));
  return row?.last ?? null;
}

/**
 * Users with an active rule due by `latestToday` (today in the furthest-ahead
 * time zone), with their time zone. Server-only: runs without a user context.
 */
export async function usersWithDueRules(db: AppDatabase, latestToday: string, limit: number) {
  return db
    .selectDistinct({ userId: recurringRules.userId, timezone: userProfiles.timezone })
    .from(recurringRules)
    .innerJoin(userProfiles, eq(userProfiles.id, recurringRules.userId))
    .where(and(eq(recurringRules.status, 'active'), lte(recurringRules.nextDate, latestToday)))
    .limit(limit);
}
