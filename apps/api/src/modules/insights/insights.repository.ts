import { and, asc, eq, isNotNull, sql } from 'drizzle-orm';
import type { AppTransaction } from '../../db/client.js';
import { transactionCategories, transactions } from '../../db/schema/index.js';

const expensesBetween = (userId: string, from: string, to: string) =>
  and(
    eq(transactions.userId, userId),
    eq(transactions.type, 'expense'),
    isNotNull(transactions.baseAmount),
    sql`${transactions.occurredOn} between ${from} and ${to}`,
  );

/** A description in a comparable form: lower case, single spaces. */
const normalised = sql<string>`lower(regexp_replace(trim(${transactions.description}), '\\s+', ' ', 'g'))`;

/** Converted expenses between two dates, with their own category. */
export function expenses(tx: AppTransaction, userId: string, from: string, to: string) {
  return tx
    .select({
      id: transactions.id,
      date: sql<string>`${transactions.occurredOn}::text`,
      month: sql<string>`to_char(${transactions.occurredOn}, 'YYYY-MM')`,
      description: transactions.description,
      key: normalised,
      amount: sql<string>`${transactions.baseAmount}::numeric(19,4)::text`,
      categoryId: sql<string>`${transactions.categoryId}`,
      categoryName: transactionCategories.name,
    })
    .from(transactions)
    .innerJoin(transactionCategories, eq(transactionCategories.id, transactions.categoryId))
    .where(expensesBetween(userId, from, to))
    .orderBy(asc(transactions.occurredOn), asc(transactions.createdAt));
}

/** Each category's converted expense amounts between two dates (for medians). */
export async function amountsByCategory(
  tx: AppTransaction,
  userId: string,
  from: string,
  to: string,
) {
  const rows = await tx
    .select({
      categoryId: sql<string>`${transactions.categoryId}`,
      amounts: sql<string[]>`array_agg(${transactions.baseAmount}::numeric(19,4)::text)`,
    })
    .from(transactions)
    .where(expensesBetween(userId, from, to))
    .groupBy(transactions.categoryId);
  return new Map(rows.map((r) => [r.categoryId, r.amounts]));
}
