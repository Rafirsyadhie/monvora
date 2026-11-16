import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { ListTransactionsQuery } from '@monvora/shared';
import type { AppDatabase, AppTransaction } from '../../db/client.js';
import { financialAccounts, transactionCategories, transactions } from '../../db/schema/index.js';
import { coveredCategories } from '../budgets/budgets.repository.js';

export type TransactionRow = typeof transactions.$inferSelect;
export type NewTransaction = typeof transactions.$inferInsert;

const counterAccounts = alias(financialAccounts, 'counter_account');
const parentCategories = alias(transactionCategories, 'parent_category');

export interface JoinedTransaction {
  t: TransactionRow;
  /** created_at with full microsecond precision, for exact keyset paging. */
  createdAtExact: string;
  accountName: string;
  accountKind: (typeof financialAccounts.$inferSelect)['kind'];
  counterName: string | null;
  counterKind: (typeof financialAccounts.$inferSelect)['kind'] | null;
  categoryName: string | null;
  categoryArchivedAt: Date | null;
  parentName: string | null;
}

/** Postgres LIKE treats % and _ as wildcards; search text must match literally. */
function escapeLike(text: string) {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export function filterConditions(userId: string, q: ListTransactionsQuery): SQL[] {
  const conditions: SQL[] = [eq(transactions.userId, userId)];
  if (q.from) conditions.push(gte(transactions.occurredOn, q.from));
  if (q.to) conditions.push(lte(transactions.occurredOn, q.to));
  if (q.type) conditions.push(eq(transactions.type, q.type));
  if (q.accountId) {
    conditions.push(
      or(eq(transactions.accountId, q.accountId), eq(transactions.counterAccountId, q.accountId))!,
    );
  }
  if (q.categoryId) {
    // A category includes its subcategories.
    conditions.push(
      sql`${transactions.categoryId} in (
        select c.id from app.transaction_categories c
        where c.user_id = ${userId} and (c.id = ${q.categoryId} or c.parent_id = ${q.categoryId}))`,
    );
  }
  if (q.budgetId) {
    conditions.push(eq(transactions.type, 'expense'));
    conditions.push(sql`${transactions.categoryId} in (${coveredCategories(userId, q.budgetId)})`);
  }
  if (q.q) {
    const pattern = `%${escapeLike(q.q)}%`;
    conditions.push(
      or(ilike(transactions.description, pattern), ilike(transactions.notes, pattern))!,
    );
  }
  return conditions;
}

export interface Cursor {
  /** Sort value: occurred_on for date sorts, amount for amount sorts. */
  v: string;
  /** created_at (exact text) for date sorts. */
  c?: string;
  i: string;
}

function cursorCondition(
  sort: ListTransactionsQuery['sort'],
  cursor: Cursor | undefined,
): SQL | undefined {
  if (!cursor) return undefined;
  switch (sort) {
    case 'date_desc':
      return sql`(${transactions.occurredOn}, ${transactions.createdAt}, ${transactions.id}) < (${cursor.v}::date, ${cursor.c}::timestamptz, ${cursor.i}::uuid)`;
    case 'date_asc':
      return sql`(${transactions.occurredOn}, ${transactions.createdAt}, ${transactions.id}) > (${cursor.v}::date, ${cursor.c}::timestamptz, ${cursor.i}::uuid)`;
    case 'amount_desc':
      return sql`(${transactions.amount}, ${transactions.id}) < (${cursor.v}::numeric, ${cursor.i}::uuid)`;
    case 'amount_asc':
      return sql`(${transactions.amount}, ${transactions.id}) > (${cursor.v}::numeric, ${cursor.i}::uuid)`;
  }
}

function orderBy(sort: ListTransactionsQuery['sort']) {
  switch (sort) {
    case 'date_desc':
      return [desc(transactions.occurredOn), desc(transactions.createdAt), desc(transactions.id)];
    case 'date_asc':
      return [asc(transactions.occurredOn), asc(transactions.createdAt), asc(transactions.id)];
    case 'amount_desc':
      return [desc(transactions.amount), desc(transactions.id)];
    case 'amount_asc':
      return [asc(transactions.amount), asc(transactions.id)];
  }
}

function joinedSelect(tx: AppTransaction) {
  return tx
    .select({
      t: transactions,
      createdAtExact: sql<string>`${transactions.createdAt}::text`,
      accountName: financialAccounts.name,
      accountKind: financialAccounts.kind,
      counterName: counterAccounts.name,
      counterKind: counterAccounts.kind,
      categoryName: transactionCategories.name,
      categoryArchivedAt: transactionCategories.archivedAt,
      parentName: parentCategories.name,
    })
    .from(transactions)
    .innerJoin(financialAccounts, eq(financialAccounts.id, transactions.accountId))
    .leftJoin(counterAccounts, eq(counterAccounts.id, transactions.counterAccountId))
    .leftJoin(transactionCategories, eq(transactionCategories.id, transactions.categoryId))
    .leftJoin(parentCategories, eq(parentCategories.id, transactionCategories.parentId));
}

export async function listTransactions(
  tx: AppTransaction,
  userId: string,
  q: ListTransactionsQuery,
  cursor: Cursor | undefined,
): Promise<JoinedTransaction[]> {
  const conditions = [...filterConditions(userId, q)];
  const after = cursorCondition(q.sort, cursor);
  if (after) conditions.push(after);
  return joinedSelect(tx)
    .where(and(...conditions))
    .orderBy(...orderBy(q.sort))
    .limit(q.limit + 1);
}

export async function findTransaction(tx: AppTransaction, userId: string, id: string) {
  const [row] = await joinedSelect(tx).where(
    and(eq(transactions.userId, userId), eq(transactions.id, id)),
  );
  return row;
}

export async function totals(tx: AppTransaction, userId: string, q: ListTransactionsQuery) {
  const [row] = await tx
    .select({
      income: sql<string>`coalesce(sum(case when ${transactions.type} = 'income' then ${transactions.baseAmount} end), 0)::numeric(19,4)::text`,
      expenses: sql<string>`coalesce(sum(case when ${transactions.type} = 'expense' then ${transactions.baseAmount} end), 0)::numeric(19,4)::text`,
      count: sql<number>`count(*)::int`,
      transferCount: sql<number>`(count(*) filter (where ${transactions.type} = 'transfer'))::int`,
      unconvertedCount: sql<number>`(count(*) filter (where ${transactions.type} <> 'transfer' and ${transactions.baseAmount} is null))::int`,
    })
    .from(transactions)
    .where(and(...filterConditions(userId, q)));
  return row!;
}

/** income − expenses per date, over every matching transaction on those dates. */
export async function dayNets(
  tx: AppTransaction,
  userId: string,
  q: ListTransactionsQuery,
  dates: string[],
) {
  if (dates.length === 0) return [];
  return tx
    .select({
      date: sql<string>`${transactions.occurredOn}::text`,
      net: sql<string>`coalesce(sum(case when ${transactions.type} = 'income' then ${transactions.baseAmount} else -${transactions.baseAmount} end), 0)::numeric(19,4)::text`,
    })
    .from(transactions)
    .where(
      and(
        ...filterConditions(userId, q),
        ne(transactions.type, 'transfer'),
        inArray(transactions.occurredOn, dates),
      ),
    )
    .groupBy(transactions.occurredOn);
}

export async function insertTransaction(tx: AppTransaction, values: NewTransaction) {
  const [row] = await tx.insert(transactions).values(values).returning({ id: transactions.id });
  if (!row) throw new Error('Transaction insert returned no row');
  return row.id;
}

export async function updateTransaction(
  tx: AppTransaction,
  userId: string,
  id: string,
  version: number,
  values: Partial<NewTransaction>,
) {
  const [row] = await tx
    .update(transactions)
    .set({ ...values, version: sql`${transactions.version} + 1` })
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.id, id),
        eq(transactions.version, version),
      ),
    )
    .returning({ id: transactions.id });
  return row?.id;
}

/** The user's transactions that still have no conversion to the base currency. */
export async function unconverted(tx: AppTransaction, userId: string) {
  return tx
    .select({
      id: transactions.id,
      amount: transactions.amount,
      currency: transactions.currency,
      baseCurrency: transactions.baseCurrency,
      occurredOn: transactions.occurredOn,
    })
    .from(transactions)
    .where(and(eq(transactions.userId, userId), isNull(transactions.baseAmount)))
    .orderBy(asc(transactions.occurredOn))
    .limit(500);
}

/** Adds a conversion only where none exists yet; a kept rate is never overwritten. */
export async function fillConversion(
  tx: AppTransaction,
  userId: string,
  id: string,
  values: Pick<NewTransaction, 'baseAmount' | 'fxRate' | 'fxSource' | 'fxRateDate'>,
) {
  const rows = await tx
    .update(transactions)
    .set({ ...values, version: sql`${transactions.version} + 1` })
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.id, id),
        isNull(transactions.baseAmount),
      ),
    )
    .returning({ id: transactions.id });
  return rows.length > 0;
}

export async function deleteTransaction(
  tx: AppTransaction,
  userId: string,
  id: string,
  version: number,
) {
  const rows = await tx
    .delete(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.id, id),
        eq(transactions.version, version),
      ),
    )
    .returning({ id: transactions.id });
  return rows.length;
}

/** Users with transactions still missing a conversion. Server-only (no user context). */
export async function usersWithUnconverted(db: AppDatabase, limit: number) {
  const rows = await db
    .selectDistinct({ userId: transactions.userId })
    .from(transactions)
    .where(isNull(transactions.baseAmount))
    .limit(limit);
  return rows.map((r) => r.userId);
}
