import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import type { AppTransaction } from '../../db/client.js';
import { savingsContributions, savingsGoals } from '../../db/schema/index.js';

export type GoalRow = typeof savingsGoals.$inferSelect;
export type NewGoal = typeof savingsGoals.$inferInsert;
export type ContributionRow = typeof savingsContributions.$inferSelect;

const allocated = sql<string>`coalesce((
  select sum(c.amount) from app.savings_contributions c
  where c.goal_id = "savings_goals"."id"), 0)::numeric(19,4)::text`;
const contributionCount = sql<number>`(
  select count(*) from app.savings_contributions c
  where c.goal_id = "savings_goals"."id")::int`;

export interface GoalWithTotals extends GoalRow {
  allocated: string;
  contributionCount: number;
}

function withTotals(tx: AppTransaction) {
  return tx
    .select({
      goal: savingsGoals,
      allocated,
      contributionCount,
    })
    .from(savingsGoals);
}

const flatten = (r: {
  goal: GoalRow;
  allocated: string;
  contributionCount: number;
}): GoalWithTotals => ({
  ...r.goal,
  allocated: r.allocated,
  contributionCount: Number(r.contributionCount),
});

export async function listGoals(tx: AppTransaction, userId: string, includeArchived: boolean) {
  const rows = await withTotals(tx)
    .where(
      and(
        eq(savingsGoals.userId, userId),
        includeArchived ? undefined : isNull(savingsGoals.archivedAt),
      ),
    )
    .orderBy(sql`${savingsGoals.targetDate} asc nulls last`, asc(savingsGoals.createdAt));
  return rows.map(flatten);
}

export async function findGoal(tx: AppTransaction, userId: string, id: string) {
  const [row] = await withTotals(tx).where(
    and(eq(savingsGoals.userId, userId), eq(savingsGoals.id, id)),
  );
  return row ? flatten(row) : undefined;
}

/** Locks the goal row, so concurrent contributions can't take it below zero. */
export async function lockGoal(tx: AppTransaction, userId: string, id: string) {
  const [row] = await tx
    .select({ id: savingsGoals.id })
    .from(savingsGoals)
    .where(and(eq(savingsGoals.userId, userId), eq(savingsGoals.id, id)))
    .for('update');
  return row;
}

export async function insertGoal(tx: AppTransaction, values: NewGoal) {
  const [row] = await tx.insert(savingsGoals).values(values).returning();
  return row!;
}

export async function updateGoal(
  tx: AppTransaction,
  userId: string,
  id: string,
  version: number,
  values: Partial<NewGoal>,
) {
  const [row] = await tx
    .update(savingsGoals)
    .set({ ...values, version: sql`${savingsGoals.version} + 1` })
    .where(
      and(
        eq(savingsGoals.userId, userId),
        eq(savingsGoals.id, id),
        eq(savingsGoals.version, version),
      ),
    )
    .returning();
  return row;
}

/** Bookkeeping after contributions change: when the target was reached. */
export async function setAchievedAt(tx: AppTransaction, id: string, achievedAt: Date | null) {
  await tx.update(savingsGoals).set({ achievedAt }).where(eq(savingsGoals.id, id));
}

export async function deleteGoal(tx: AppTransaction, userId: string, id: string) {
  const rows = await tx
    .delete(savingsGoals)
    .where(and(eq(savingsGoals.userId, userId), eq(savingsGoals.id, id)))
    .returning({ id: savingsGoals.id });
  return rows.length;
}

export async function contributionsFor(tx: AppTransaction, userId: string, goalId: string) {
  return tx
    .select()
    .from(savingsContributions)
    .where(and(eq(savingsContributions.userId, userId), eq(savingsContributions.goalId, goalId)))
    .orderBy(desc(savingsContributions.contributedOn), desc(savingsContributions.createdAt))
    .limit(200);
}

export async function insertContribution(
  tx: AppTransaction,
  values: typeof savingsContributions.$inferInsert,
) {
  const [row] = await tx.insert(savingsContributions).values(values).returning();
  return row!;
}

export async function findContribution(tx: AppTransaction, userId: string, id: string) {
  const [row] = await tx
    .select()
    .from(savingsContributions)
    .where(and(eq(savingsContributions.userId, userId), eq(savingsContributions.id, id)));
  return row;
}

export async function deleteContribution(tx: AppTransaction, userId: string, id: string) {
  await tx
    .delete(savingsContributions)
    .where(and(eq(savingsContributions.userId, userId), eq(savingsContributions.id, id)));
}
