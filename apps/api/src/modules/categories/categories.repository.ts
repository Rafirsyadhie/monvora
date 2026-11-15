import { and, asc, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { DEFAULT_CATEGORIES } from '@monvora/shared';
import type { AppTransaction } from '../../db/client.js';
import { transactionCategories, transactions } from '../../db/schema/index.js';

export type CategoryRow = typeof transactionCategories.$inferSelect;
export type NewCategory = typeof transactionCategories.$inferInsert;
export interface CategoryWithCount extends CategoryRow {
  transactionCount: number;
}

/** Outer row id written in full; see accounts.repository for why. */
const OUTER_CATEGORY_ID = sql.raw('"transaction_categories"."id"');
const transactionCountSql = sql<number>`(
  select count(*)::int from app.transactions t where t.category_id = ${OUTER_CATEGORY_ID}
)`;

/** Copies the default categories to a user. Idempotent (unique per user + system key). */
export async function insertDefaultCategories(tx: AppTransaction, userId: string): Promise<void> {
  await tx
    .insert(transactionCategories)
    .values(
      DEFAULT_CATEGORIES.map((c, index) => ({
        userId,
        kind: c.kind,
        name: c.name,
        systemKey: c.key,
        sortOrder: index,
      })),
    )
    .onConflictDoNothing();
}

async function select(tx: AppTransaction, where: SQL | undefined): Promise<CategoryWithCount[]> {
  const rows = await tx
    .select({ category: transactionCategories, transactionCount: transactionCountSql })
    .from(transactionCategories)
    .where(where)
    .orderBy(
      asc(transactionCategories.kind),
      asc(transactionCategories.sortOrder),
      asc(transactionCategories.name),
    );
  return rows.map((r) => ({ ...r.category, transactionCount: Number(r.transactionCount) }));
}

export function listCategories(tx: AppTransaction, userId: string, includeArchived: boolean) {
  return select(
    tx,
    includeArchived
      ? eq(transactionCategories.userId, userId)
      : and(eq(transactionCategories.userId, userId), isNull(transactionCategories.archivedAt)),
  );
}

export async function findCategory(tx: AppTransaction, userId: string, id: string) {
  const rows = await select(
    tx,
    and(eq(transactionCategories.userId, userId), eq(transactionCategories.id, id)),
  );
  return rows[0];
}

export async function childCount(tx: AppTransaction, userId: string, parentId: string) {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(transactionCategories)
    .where(
      and(eq(transactionCategories.userId, userId), eq(transactionCategories.parentId, parentId)),
    );
  return Number(row?.n ?? 0);
}

export async function maxSortOrder(tx: AppTransaction, userId: string) {
  const [row] = await tx
    .select({ max: sql<number>`coalesce(max(${transactionCategories.sortOrder}), -1)` })
    .from(transactionCategories)
    .where(eq(transactionCategories.userId, userId));
  return Number(row?.max ?? -1);
}

export async function insertCategory(tx: AppTransaction, values: NewCategory) {
  const [row] = await tx.insert(transactionCategories).values(values).returning();
  if (!row) throw new Error('Category insert returned no row');
  return row;
}

export async function updateCategory(
  tx: AppTransaction,
  userId: string,
  id: string,
  version: number,
  patch: Partial<NewCategory>,
) {
  const [row] = await tx
    .update(transactionCategories)
    .set({ ...patch, version: sql`${transactionCategories.version} + 1` })
    .where(
      and(
        eq(transactionCategories.userId, userId),
        eq(transactionCategories.id, id),
        eq(transactionCategories.version, version),
      ),
    )
    .returning();
  return row;
}

/** Archives (or restores) a category and its subcategories together. */
export async function setArchivedWithChildren(
  tx: AppTransaction,
  userId: string,
  id: string,
  archivedAt: Date | null,
) {
  await tx
    .update(transactionCategories)
    .set({ archivedAt, version: sql`${transactionCategories.version} + 1` })
    .where(
      and(
        eq(transactionCategories.userId, userId),
        or(eq(transactionCategories.id, id), eq(transactionCategories.parentId, id)),
      ),
    );
}

export async function moveTransactions(
  tx: AppTransaction,
  userId: string,
  fromIds: string[],
  toId: string,
): Promise<number> {
  const moved = await tx
    .update(transactions)
    .set({ categoryId: toId, version: sql`${transactions.version} + 1` })
    .where(and(eq(transactions.userId, userId), inArray(transactions.categoryId, fromIds)))
    .returning({ id: transactions.id });
  return moved.length;
}

export async function deleteCategory(tx: AppTransaction, userId: string, id: string) {
  await tx
    .delete(transactionCategories)
    .where(and(eq(transactionCategories.userId, userId), eq(transactionCategories.id, id)));
}
