import { and, asc, eq, isNull, sql, type SQL } from 'drizzle-orm';
import type { AppTransaction } from '../../db/client.js';
import { financialAccounts } from '../../db/schema/index.js';

export type AccountRow = typeof financialAccounts.$inferSelect;
export type NewAccount = typeof financialAccounts.$inferInsert;

export interface AccountWithBalance extends AccountRow {
  balance: string;
  transactionCount: number;
}

/**
 * The outer row's id, written out in full. In single-table selects Drizzle
 * renders `${financialAccounts.id}` as a bare "id", which inside a correlated
 * subquery would silently bind to the inner table's id instead.
 */
const OUTER_ACCOUNT_ID = sql.raw('"financial_accounts"."id"');

/**
 * balance = opening + income − expenses − transfers out + transfers in.
 * Computed on every read, so edits and deletions can never leave it stale.
 */
const balanceSql = sql<string>`(
  ${financialAccounts.openingBalance}
  + coalesce((select sum(case when t.type = 'income' then t.amount else -t.amount end)
              from app.transactions t where t.account_id = ${OUTER_ACCOUNT_ID}), 0)
  + coalesce((select sum(t.counter_amount)
              from app.transactions t where t.counter_account_id = ${OUTER_ACCOUNT_ID}), 0)
)::numeric(19,4)::text`;

const transactionCountSql = sql<number>`(
  select count(*)::int from app.transactions t
  where t.account_id = ${OUTER_ACCOUNT_ID} or t.counter_account_id = ${OUTER_ACCOUNT_ID}
)`;

function selectWithBalance(tx: AppTransaction, where: SQL | undefined) {
  return tx
    .select({
      account: financialAccounts,
      balance: balanceSql,
      transactionCount: transactionCountSql,
    })
    .from(financialAccounts)
    .where(where)
    .orderBy(asc(financialAccounts.sortOrder), asc(financialAccounts.createdAt));
}

function flatten(rows: { account: AccountRow; balance: string; transactionCount: number }[]) {
  return rows.map((r) => ({
    ...r.account,
    balance: r.balance,
    transactionCount: Number(r.transactionCount),
  }));
}

export async function listAccounts(
  tx: AppTransaction,
  userId: string,
  { includeArchived }: { includeArchived: boolean },
): Promise<AccountWithBalance[]> {
  const where = includeArchived
    ? eq(financialAccounts.userId, userId)
    : and(eq(financialAccounts.userId, userId), isNull(financialAccounts.archivedAt));
  return flatten(await selectWithBalance(tx, where));
}

export async function findAccount(
  tx: AppTransaction,
  userId: string,
  id: string,
): Promise<AccountWithBalance | undefined> {
  const rows = await selectWithBalance(
    tx,
    and(eq(financialAccounts.userId, userId), eq(financialAccounts.id, id)),
  );
  return flatten(rows)[0];
}

export async function insertAccount(tx: AppTransaction, values: NewAccount): Promise<AccountRow> {
  const [row] = await tx.insert(financialAccounts).values(values).returning();
  if (!row) throw new Error('Account insert returned no row');
  return row;
}

/** Applies a change only if the caller saw the latest version (optimistic locking). */
export async function updateAccount(
  tx: AppTransaction,
  userId: string,
  id: string,
  version: number,
  patch: Partial<NewAccount>,
): Promise<AccountRow | undefined> {
  const [row] = await tx
    .update(financialAccounts)
    .set({ ...patch, version: sql`${financialAccounts.version} + 1` })
    .where(
      and(
        eq(financialAccounts.userId, userId),
        eq(financialAccounts.id, id),
        eq(financialAccounts.version, version),
      ),
    )
    .returning();
  return row;
}

export async function deleteAccount(
  tx: AppTransaction,
  userId: string,
  id: string,
): Promise<number> {
  const rows = await tx
    .delete(financialAccounts)
    .where(and(eq(financialAccounts.userId, userId), eq(financialAccounts.id, id)))
    .returning({ id: financialAccounts.id });
  return rows.length;
}

export async function maxSortOrder(tx: AppTransaction, userId: string): Promise<number> {
  const [row] = await tx
    .select({ max: sql<number>`coalesce(max(${financialAccounts.sortOrder}), -1)` })
    .from(financialAccounts)
    .where(eq(financialAccounts.userId, userId));
  return Number(row?.max ?? -1);
}
