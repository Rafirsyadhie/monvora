import { and, asc, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { AppTransaction } from '../../db/client.js';
import {
  budgetCategories,
  budgetLimits,
  budgets,
  transactionCategories,
  transactions,
} from '../../db/schema/index.js';

export type BudgetRow = typeof budgets.$inferSelect;
export type NewBudget = typeof budgets.$inferInsert;

const parentCategories = alias(transactionCategories, 'parent_category');

/**
 * The categories a budget counts, as a subquery: the ones chosen plus their
 * subcategories. A set, so choosing a parent and its child never counts twice.
 */
export function coveredCategories(userId: string, budgetId: string): SQL {
  return sql`select c.id from app.transaction_categories c
    where c.user_id = ${userId}
      and (c.id in (select bc.category_id from app.budget_categories bc
                    where bc.budget_id = ${budgetId} and bc.user_id = ${userId})
        or c.parent_id in (select bc.category_id from app.budget_categories bc
                           where bc.budget_id = ${budgetId} and bc.user_id = ${userId}))`;
}

export async function listBudgets(tx: AppTransaction, userId: string, includeArchived: boolean) {
  return tx
    .select()
    .from(budgets)
    .where(
      and(eq(budgets.userId, userId), includeArchived ? undefined : isNull(budgets.archivedAt)),
    )
    .orderBy(asc(budgets.name));
}

export async function findBudget(tx: AppTransaction, userId: string, id: string) {
  const [row] = await tx
    .select()
    .from(budgets)
    .where(and(eq(budgets.userId, userId), eq(budgets.id, id)));
  return row;
}

export async function categoriesFor(tx: AppTransaction, userId: string, budgetIds: string[]) {
  if (budgetIds.length === 0) return [];
  return tx
    .select({
      budgetId: budgetCategories.budgetId,
      id: transactionCategories.id,
      name: transactionCategories.name,
      parentName: parentCategories.name,
      archivedAt: transactionCategories.archivedAt,
    })
    .from(budgetCategories)
    .innerJoin(transactionCategories, eq(transactionCategories.id, budgetCategories.categoryId))
    .leftJoin(parentCategories, eq(parentCategories.id, transactionCategories.parentId))
    .where(and(eq(budgetCategories.userId, userId), inArray(budgetCategories.budgetId, budgetIds)))
    .orderBy(asc(transactionCategories.name));
}

export async function limitsFor(tx: AppTransaction, userId: string, budgetIds: string[]) {
  if (budgetIds.length === 0) return [];
  return tx
    .select({
      budgetId: budgetLimits.budgetId,
      effectiveFrom: budgetLimits.effectiveFrom,
      amount: budgetLimits.amount,
    })
    .from(budgetLimits)
    .where(and(eq(budgetLimits.userId, userId), inArray(budgetLimits.budgetId, budgetIds)))
    .orderBy(asc(budgetLimits.effectiveFrom));
}

/** Expense totals per day between two dates, for the budget's categories. */
export async function spendingByDay(
  tx: AppTransaction,
  userId: string,
  budgetId: string,
  from: string,
  to: string,
) {
  return tx
    .select({
      date: sql<string>`${transactions.occurredOn}::text`,
      spent: sql<string>`coalesce(sum(${transactions.baseAmount}), 0)::numeric(19,4)::text`,
      count: sql<number>`count(*)::int`,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.type, 'expense'),
        sql`${transactions.occurredOn} between ${from} and ${to}`,
        sql`${transactions.categoryId} in (${coveredCategories(userId, budgetId)})`,
      ),
    )
    .groupBy(transactions.occurredOn);
}

export async function insertBudget(tx: AppTransaction, values: NewBudget) {
  const [row] = await tx.insert(budgets).values(values).returning();
  if (!row) throw new Error('Budget insert returned no row');
  return row;
}

export async function updateBudget(
  tx: AppTransaction,
  userId: string,
  id: string,
  version: number,
  values: Partial<NewBudget>,
) {
  const [row] = await tx
    .update(budgets)
    .set({ ...values, version: sql`${budgets.version} + 1` })
    .where(and(eq(budgets.userId, userId), eq(budgets.id, id), eq(budgets.version, version)))
    .returning();
  return row;
}

export async function replaceCategories(
  tx: AppTransaction,
  userId: string,
  budgetId: string,
  categoryIds: string[],
) {
  await tx
    .delete(budgetCategories)
    .where(and(eq(budgetCategories.userId, userId), eq(budgetCategories.budgetId, budgetId)));
  await tx
    .insert(budgetCategories)
    .values(categoryIds.map((categoryId) => ({ budgetId, userId, categoryId })));
}

/** Sets the limit from a date on; a second change on the same date replaces the first. */
export async function upsertLimit(
  tx: AppTransaction,
  userId: string,
  budgetId: string,
  effectiveFrom: string,
  amount: string,
) {
  await tx
    .insert(budgetLimits)
    .values({ budgetId, userId, effectiveFrom, amount })
    .onConflictDoUpdate({
      target: [budgetLimits.budgetId, budgetLimits.effectiveFrom],
      set: { amount },
    });
}

/** One-off budgets have a single limit, dated at their start. */
export async function moveOnlyLimit(
  tx: AppTransaction,
  userId: string,
  budgetId: string,
  effectiveFrom: string,
) {
  await tx
    .update(budgetLimits)
    .set({ effectiveFrom })
    .where(and(eq(budgetLimits.userId, userId), eq(budgetLimits.budgetId, budgetId)));
}

export async function deleteBudget(tx: AppTransaction, userId: string, id: string) {
  const rows = await tx
    .delete(budgets)
    .where(and(eq(budgets.userId, userId), eq(budgets.id, id)))
    .returning({ id: budgets.id });
  return rows.length;
}

export async function findCategories(tx: AppTransaction, userId: string, ids: string[]) {
  return tx
    .select({
      id: transactionCategories.id,
      kind: transactionCategories.kind,
      archivedAt: transactionCategories.archivedAt,
    })
    .from(transactionCategories)
    .where(and(eq(transactionCategories.userId, userId), inArray(transactionCategories.id, ids)));
}
