import { and, asc, eq, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { AppTransaction } from '../../db/client.js';
import { financialAccounts, transactionCategories, transactions } from '../../db/schema/index.js';

const counterAccounts = alias(financialAccounts, 'counter_account');

/** A month holds at most this many transactions on the calendar (personal scale). */
export const MONTH_LIMIT = 2000;

/** Every transaction between two dates, with the names needed to label it. */
export async function transactionsBetween(
  tx: AppTransaction,
  userId: string,
  from: string,
  to: string,
) {
  return tx
    .select({
      id: transactions.id,
      date: sql<string>`${transactions.occurredOn}::text`,
      type: transactions.type,
      amount: transactions.amount,
      currency: transactions.currency,
      baseAmount: transactions.baseAmount,
      description: transactions.description,
      accountName: financialAccounts.name,
      counterName: counterAccounts.name,
      categoryName: transactionCategories.name,
    })
    .from(transactions)
    .innerJoin(financialAccounts, eq(financialAccounts.id, transactions.accountId))
    .leftJoin(counterAccounts, eq(counterAccounts.id, transactions.counterAccountId))
    .leftJoin(transactionCategories, eq(transactionCategories.id, transactions.categoryId))
    .where(
      and(
        eq(transactions.userId, userId),
        sql`${transactions.occurredOn} between ${from} and ${to}`,
      ),
    )
    .orderBy(asc(transactions.occurredOn), asc(transactions.createdAt))
    .limit(MONTH_LIMIT);
}
