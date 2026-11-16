import { and, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { LIABILITY_ACCOUNT_KINDS } from '@monvora/shared';
import { alias } from 'drizzle-orm/pg-core';
import type { AppTransaction } from '../../db/client.js';
import {
  debtPayments,
  financialAccounts,
  savingsContributions,
  transactionCategories,
  transactions,
} from '../../db/schema/index.js';

const between = (from: string, to: string) =>
  sql`${transactions.occurredOn} between ${from} and ${to}`;

/** Converted totals per top-level category for income or expenses, largest first. */
export async function categoryTotals(
  tx: AppTransaction,
  userId: string,
  type: 'income' | 'expense',
  from: string,
  to: string,
) {
  const top = sql<string>`coalesce(${transactionCategories.parentId}, ${transactionCategories.id})`;
  const amount = sql`sum(${transactions.baseAmount})`;
  const rows = await tx
    .select({
      categoryId: top,
      amount: sql<string>`${amount}::numeric(19,4)::text`,
      count: sql<number>`count(*)::int`,
    })
    .from(transactions)
    .innerJoin(transactionCategories, eq(transactionCategories.id, transactions.categoryId))
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.type, type),
        isNotNull(transactions.baseAmount),
        between(from, to),
      ),
    )
    .groupBy(top)
    .orderBy(desc(amount), top);
  if (rows.length === 0) return [];
  const names = await tx
    .select({ id: transactionCategories.id, name: transactionCategories.name })
    .from(transactionCategories)
    .where(
      and(
        eq(transactionCategories.userId, userId),
        inArray(
          transactionCategories.id,
          rows.map((r) => r.categoryId),
        ),
      ),
    );
  const nameOf = new Map(names.map((n) => [n.id, n.name]));
  return rows.map((r) => ({ ...r, name: nameOf.get(r.categoryId) ?? 'Uncategorised' }));
}

/** The largest expenses of the period by base amount. */
export async function largestExpenses(
  tx: AppTransaction,
  userId: string,
  from: string,
  to: string,
  limit: number,
) {
  return tx
    .select({
      id: transactions.id,
      date: sql<string>`${transactions.occurredOn}::text`,
      description: transactions.description,
      category: transactionCategories.name,
      account: financialAccounts.name,
      amount: transactions.amount,
      currency: transactions.currency,
      baseAmount: transactions.baseAmount,
    })
    .from(transactions)
    .innerJoin(financialAccounts, eq(financialAccounts.id, transactions.accountId))
    .leftJoin(transactionCategories, eq(transactionCategories.id, transactions.categoryId))
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.type, 'expense'),
        isNotNull(transactions.baseAmount),
        between(from, to),
      ),
    )
    .orderBy(desc(transactions.baseAmount), desc(transactions.occurredOn))
    .limit(limit);
}

/** Net amount moved into each goal during the period (withdrawals are negative). */
export async function goalMovements(tx: AppTransaction, userId: string, from: string, to: string) {
  return tx
    .select({
      goalId: savingsContributions.goalId,
      amount: sql<string>`sum(${savingsContributions.amount})::numeric(19,4)::text`,
    })
    .from(savingsContributions)
    .where(
      and(
        eq(savingsContributions.userId, userId),
        sql`${savingsContributions.contributedOn} between ${from} and ${to}`,
      ),
    )
    .groupBy(savingsContributions.goalId);
}

const debtAccounts = alias(financialAccounts, 'debt_account');

/**
 * Money paid into each liability account during the period (transfers in),
 * with the interest and fee parts recorded by "Record payment".
 */
export async function debtPaymentsBetween(
  tx: AppTransaction,
  userId: string,
  from: string,
  to: string,
) {
  return tx
    .select({
      accountId: debtAccounts.id,
      paid: sql<string>`sum(${transactions.counterAmount})::numeric(19,4)::text`,
      interest: sql<string>`coalesce(sum(${debtPayments.interest}), 0)::numeric(19,4)::text`,
      fees: sql<string>`coalesce(sum(${debtPayments.fees}), 0)::numeric(19,4)::text`,
    })
    .from(transactions)
    .innerJoin(debtAccounts, eq(debtAccounts.id, transactions.counterAccountId))
    .leftJoin(debtPayments, eq(debtPayments.transferTransactionId, transactions.id))
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.type, 'transfer'),
        inArray(debtAccounts.kind, [...LIABILITY_ACCOUNT_KINDS]),
        between(from, to),
      ),
    )
    .groupBy(debtAccounts.id);
}
