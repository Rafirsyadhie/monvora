import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { AppTransaction } from '../../db/client.js';
import { debtPayments, debtTerms, financialAccounts, transactions } from '../../db/schema/index.js';

export type TermsRow = typeof debtTerms.$inferSelect;
export type NewTerms = typeof debtTerms.$inferInsert;
export type PaymentRow = typeof debtPayments.$inferSelect;

export async function termsFor(tx: AppTransaction, userId: string, accountIds: string[]) {
  if (accountIds.length === 0) return [];
  return tx
    .select()
    .from(debtTerms)
    .where(and(eq(debtTerms.userId, userId), inArray(debtTerms.accountId, accountIds)));
}

export async function insertTerms(tx: AppTransaction, values: NewTerms) {
  const [row] = await tx.insert(debtTerms).values(values).returning();
  return row!;
}

export async function updateTerms(
  tx: AppTransaction,
  userId: string,
  accountId: string,
  version: number,
  values: Partial<NewTerms>,
) {
  const [row] = await tx
    .update(debtTerms)
    .set({ ...values, version: sql`${debtTerms.version} + 1` })
    .where(
      and(
        eq(debtTerms.userId, userId),
        eq(debtTerms.accountId, accountId),
        eq(debtTerms.version, version),
      ),
    )
    .returning();
  return row;
}

export async function deleteTerms(tx: AppTransaction, userId: string, accountId: string) {
  const rows = await tx
    .delete(debtTerms)
    .where(and(eq(debtTerms.userId, userId), eq(debtTerms.accountId, accountId)))
    .returning({ id: debtTerms.accountId });
  return rows.length;
}

const fromAccounts = alias(financialAccounts, 'from_account');

/**
 * Money that went into a debt account: every transfer into it (whether or not
 * it was recorded with "Record payment"), with its interest/fee split if any.
 */
export async function paymentsInto(
  tx: AppTransaction,
  userId: string,
  accountId: string,
  limit = 100,
) {
  return tx
    .select({
      transactionId: transactions.id,
      paidOn: transactions.occurredOn,
      received: transactions.counterAmount,
      description: transactions.description,
      fromId: fromAccounts.id,
      fromName: fromAccounts.name,
      paymentId: debtPayments.id,
      interest: debtPayments.interest,
      fees: debtPayments.fees,
    })
    .from(transactions)
    .innerJoin(fromAccounts, eq(fromAccounts.id, transactions.accountId))
    .leftJoin(debtPayments, eq(debtPayments.transferTransactionId, transactions.id))
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.type, 'transfer'),
        eq(transactions.counterAccountId, accountId),
      ),
    )
    .orderBy(desc(transactions.occurredOn), desc(transactions.createdAt))
    .limit(limit);
}

/** Totals over everything paid into a debt account, and the recorded interest and fees. */
export async function paymentTotals(tx: AppTransaction, userId: string, accountId: string) {
  const [paid] = await tx
    .select({
      paid: sql<string>`coalesce(sum(${transactions.counterAmount}), 0)::numeric(19,4)::text`,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.type, 'transfer'),
        eq(transactions.counterAccountId, accountId),
      ),
    );
  const [split] = await tx
    .select({
      interest: sql<string>`coalesce(sum(${debtPayments.interest}), 0)::numeric(19,4)::text`,
      fees: sql<string>`coalesce(sum(${debtPayments.fees}), 0)::numeric(19,4)::text`,
    })
    .from(debtPayments)
    .where(and(eq(debtPayments.userId, userId), eq(debtPayments.accountId, accountId)));
  return { paid: paid!.paid, interest: split!.interest, fees: split!.fees };
}

export async function insertPayment(tx: AppTransaction, values: typeof debtPayments.$inferInsert) {
  const [row] = await tx.insert(debtPayments).values(values).returning();
  return row!;
}

export async function findPayment(tx: AppTransaction, userId: string, id: string) {
  const [row] = await tx
    .select()
    .from(debtPayments)
    .where(and(eq(debtPayments.userId, userId), eq(debtPayments.id, id)));
  return row;
}

/** Removes the payment's transactions; deleting the transfer removes the record itself. */
export async function deletePaymentTransactions(
  tx: AppTransaction,
  userId: string,
  payment: PaymentRow,
) {
  const ids = [
    payment.interestTransactionId,
    payment.feeTransactionId,
    payment.transferTransactionId,
  ].filter((id): id is string => Boolean(id));
  await tx
    .delete(transactions)
    .where(and(eq(transactions.userId, userId), inArray(transactions.id, ids)));
}
