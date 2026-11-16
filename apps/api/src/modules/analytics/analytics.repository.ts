import { and, eq, inArray, isNotNull, ne, sql } from 'drizzle-orm';
import type { AppTransaction } from '../../db/client.js';
import { transactionCategories, transactions } from '../../db/schema/index.js';

const month = sql<string>`to_char(${transactions.occurredOn}, 'YYYY-MM')`;
const between = (from: string, to: string) =>
  sql`${transactions.occurredOn} between ${from} and ${to}`;

/** Income and expenses per calendar month, in the base currency. Transfers excluded. */
export async function monthlyTotals(tx: AppTransaction, userId: string, from: string, to: string) {
  return tx
    .select({
      month,
      income: sql<string>`coalesce(sum(${transactions.baseAmount}) filter (where ${transactions.type} = 'income'), 0)::numeric(19,4)::text`,
      expenses: sql<string>`coalesce(sum(${transactions.baseAmount}) filter (where ${transactions.type} = 'expense'), 0)::numeric(19,4)::text`,
      count: sql<number>`count(*)::int`,
      unconverted: sql<number>`(count(*) filter (where ${transactions.baseAmount} is null))::int`,
    })
    .from(transactions)
    .where(
      and(eq(transactions.userId, userId), ne(transactions.type, 'transfer'), between(from, to)),
    )
    .groupBy(month);
}

/** Converted spending per top-level category and month. */
export async function categoryMonthly(
  tx: AppTransaction,
  userId: string,
  from: string,
  to: string,
) {
  const top = sql<string>`coalesce(${transactionCategories.parentId}, ${transactionCategories.id})`;
  const rows = await tx
    .select({
      categoryId: top,
      month,
      amount: sql<string>`sum(${transactions.baseAmount})::numeric(19,4)::text`,
    })
    .from(transactions)
    .innerJoin(transactionCategories, eq(transactionCategories.id, transactions.categoryId))
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.type, 'expense'),
        isNotNull(transactions.baseAmount),
        between(from, to),
      ),
    )
    .groupBy(top, month);
  const ids = [...new Set(rows.map((r) => r.categoryId))];
  const names =
    ids.length === 0
      ? []
      : await tx
          .select({ id: transactionCategories.id, name: transactionCategories.name })
          .from(transactionCategories)
          .where(
            and(eq(transactionCategories.userId, userId), inArray(transactionCategories.id, ids)),
          );
  const nameOf = new Map(names.map((n) => [n.id, n.name]));
  return rows.map((r) => ({ ...r, name: nameOf.get(r.categoryId) ?? 'Uncategorised' }));
}

/** The first date with any income or expense, or null. */
export async function firstActivity(tx: AppTransaction, userId: string) {
  const [row] = await tx
    .select({ first: sql<string | null>`min(${transactions.occurredOn})::text` })
    .from(transactions)
    .where(and(eq(transactions.userId, userId), ne(transactions.type, 'transfer')));
  return row?.first ?? null;
}
