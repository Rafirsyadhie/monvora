import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { AppTransaction } from '../../db/client.js';
import {
  financialAccounts,
  importBatches,
  importProfiles,
  transactions,
} from '../../db/schema/index.js';

export type ProfileRow = typeof importProfiles.$inferSelect;
export type NewTransactionRow = typeof transactions.$inferInsert;

export function listProfiles(tx: AppTransaction, userId: string) {
  return tx
    .select()
    .from(importProfiles)
    .where(eq(importProfiles.userId, userId))
    .orderBy(asc(importProfiles.name));
}

export async function findProfile(tx: AppTransaction, userId: string, id: string) {
  const [row] = await tx
    .select()
    .from(importProfiles)
    .where(and(eq(importProfiles.userId, userId), eq(importProfiles.id, id)));
  return row;
}

export async function insertProfile(
  tx: AppTransaction,
  values: typeof importProfiles.$inferInsert,
) {
  const [row] = await tx.insert(importProfiles).values(values).returning();
  return row!;
}

export async function updateProfile(
  tx: AppTransaction,
  userId: string,
  id: string,
  version: number,
  values: Partial<typeof importProfiles.$inferInsert>,
) {
  const [row] = await tx
    .update(importProfiles)
    .set({ ...values, version: sql`${importProfiles.version} + 1`, updatedAt: new Date() })
    .where(
      and(
        eq(importProfiles.userId, userId),
        eq(importProfiles.id, id),
        eq(importProfiles.version, version),
      ),
    )
    .returning();
  return row;
}

export async function deleteProfile(tx: AppTransaction, userId: string, id: string) {
  const rows = await tx
    .delete(importProfiles)
    .where(and(eq(importProfiles.userId, userId), eq(importProfiles.id, id)))
    .returning({ id: importProfiles.id });
  return rows.length;
}

/** Income and expenses already on the account between two dates (for duplicate checks). */
export function existingOnAccount(
  tx: AppTransaction,
  userId: string,
  accountId: string,
  from: string,
  to: string,
) {
  return tx
    .select({
      id: transactions.id,
      date: sql<string>`${transactions.occurredOn}::text`,
      type: transactions.type,
      amount: sql<string>`${transactions.amount}::numeric(19,4)::text`,
      description: transactions.description,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.accountId, accountId),
        sql`${transactions.type} in ('income', 'expense')`,
        sql`${transactions.occurredOn} between ${from} and ${to}`,
      ),
    )
    .orderBy(asc(transactions.occurredOn), asc(transactions.createdAt));
}

export async function insertBatch(tx: AppTransaction, values: typeof importBatches.$inferInsert) {
  const [row] = await tx.insert(importBatches).values(values).returning();
  return row!;
}

/** Inserts many transactions; chunked to stay well within parameter limits. */
export async function insertTransactions(tx: AppTransaction, rows: NewTransactionRow[]) {
  for (let i = 0; i < rows.length; i += 250) {
    await tx.insert(transactions).values(rows.slice(i, i + 250));
  }
}

const remaining = sql<number>`(
  select count(*)::int from app.transactions t where t.import_batch_id = "import_batches"."id"
)`;

export function listBatches(tx: AppTransaction, userId: string, limit = 20) {
  return tx
    .select({
      id: importBatches.id,
      fileName: importBatches.fileName,
      accountId: importBatches.accountId,
      accountName: financialAccounts.name,
      rowCount: importBatches.rowCount,
      importedCount: importBatches.importedCount,
      remaining,
      createdAt: importBatches.createdAt,
    })
    .from(importBatches)
    .innerJoin(financialAccounts, eq(financialAccounts.id, importBatches.accountId))
    .where(eq(importBatches.userId, userId))
    .orderBy(desc(importBatches.createdAt))
    .limit(limit);
}

export async function findBatch(tx: AppTransaction, userId: string, id: string) {
  const [row] = await tx
    .select()
    .from(importBatches)
    .where(and(eq(importBatches.userId, userId), eq(importBatches.id, id)));
  return row;
}

/** Removes an import's transactions, then the import itself. Returns how many went. */
export async function deleteBatch(tx: AppTransaction, userId: string, id: string) {
  const removed = await tx
    .delete(transactions)
    .where(and(eq(transactions.userId, userId), eq(transactions.importBatchId, id)))
    .returning({ id: transactions.id });
  await tx
    .delete(importBatches)
    .where(and(eq(importBatches.userId, userId), eq(importBatches.id, id)));
  return removed.length;
}
