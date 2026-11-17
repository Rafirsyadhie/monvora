import { and, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import type { AppTransaction } from '../../db/client.js';
import { transactionCategories, transactions } from '../../db/schema/index.js';

/** Subcategories roll up into their top-level category. */
const topCategory = sql<string>`coalesce(${transactionCategories.parentId}, ${transactionCategories.id})`;

/** Converted expense totals per top-level category between two dates, largest first. */
export async function spendingByCategory(
  tx: AppTransaction,
  userId: string,
  from: string,
  to: string,
) {
  const amount = sql`sum(${transactions.baseAmount})`;
  const groups = await tx
    .select({
      categoryId: topCategory,
      amount: sql<string>`${amount}::numeric(19,4)::text`,
      count: sql<number>`count(*)::int`,
    })
    .from(transactions)
    .innerJoin(transactionCategories, eq(transactionCategories.id, transactions.categoryId))
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.type, 'expense'),
        isNotNull(transactions.baseAmount),
        sql`${transactions.occurredOn} between ${from} and ${to}`,
      ),
    )
    .groupBy(topCategory)
    .orderBy(desc(amount), topCategory);
  if (groups.length === 0) return [];
  const names = await tx
    .select({ id: transactionCategories.id, name: transactionCategories.name })
    .from(transactionCategories)
    .where(
      and(
        eq(transactionCategories.userId, userId),
        inArray(
          transactionCategories.id,
          groups.map((g) => g.categoryId),
        ),
      ),
    );
  const nameOf = new Map(names.map((n) => [n.id, n.name]));
  return groups.map((g) => ({ ...g, name: nameOf.get(g.categoryId) ?? 'Uncategorised' }));
}

export async function hasTransactions(tx: AppTransaction, userId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: transactions.id })
    .from(transactions)
    .where(eq(transactions.userId, userId))
    .limit(1);
  return Boolean(row);
}

/** Converted expense totals per day between two dates (days without spending are absent). */
export async function dailyExpenses(tx: AppTransaction, userId: string, from: string, to: string) {
  return tx
    .select({
      date: transactions.occurredOn,
      amount: sql<string>`sum(${transactions.baseAmount})::numeric(19,4)::text`,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.type, 'expense'),
        isNotNull(transactions.baseAmount),
        sql`${transactions.occurredOn} between ${from} and ${to}`,
      ),
    )
    .groupBy(transactions.occurredOn);
}
