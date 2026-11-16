import { and, asc, eq, sql, type SQL } from 'drizzle-orm';
import { alias, type PgColumn, type PgTable } from 'drizzle-orm/pg-core';
import {
  EXPORT_FORMAT,
  EXPORT_VERSION,
  TRANSACTION_CSV_COLUMNS,
  safeCsvText,
  todayIn,
  toCsv,
  type ExportData,
  type ExportTransactionsQuery,
  type MonvoraExport,
} from '@monvora/shared';
import { dec, toScale } from '@monvora/finance';
import type { AuthContext } from '../../auth/types.js';
import type { AppDatabase, AppTransaction } from '../../db/client.js';
import { withUser } from '../../db/rls.js';
import {
  assetValuations,
  budgetCategories,
  budgetLimits,
  budgets,
  debtPayments,
  debtTerms,
  financialAccounts,
  importBatches,
  importProfiles,
  manualAssets,
  recurringOccurrences,
  recurringRules,
  savingsContributions,
  savingsGoals,
  transactionCategories,
  transactions,
} from '../../db/schema/index.js';
import { loadMe } from '../me/me.service.js';

const counterAccounts = alias(financialAccounts, 'counter_account');

/**
 * The database schema exports come from (the newest migration's tag). A test
 * keeps it equal to the migration journal.
 */
export const EXPORT_SCHEMA = '0009_dashboard_layout';

/**
 * Transactions as spreadsheet-friendly CSV: one row each, ISO dates, plain
 * decimal amounts, a signed amount column for quick totals, and text cells
 * that can't run as formulas.
 */
export async function transactionsCsv(
  db: AppDatabase,
  auth: AuthContext,
  query: ExportTransactionsQuery,
): Promise<{ csv: string; filename: string }> {
  return withUser(db, auth, async (tx) => {
    const me = await loadMe(tx, auth);
    const today = todayIn(me.profile.timezone);
    const where: SQL[] = [eq(transactions.userId, auth.userId)];
    if (query.from) where.push(sql`${transactions.occurredOn} >= ${query.from}`);
    if (query.to) where.push(sql`${transactions.occurredOn} <= ${query.to}`);
    if (query.accountId) {
      where.push(
        sql`(${transactions.accountId} = ${query.accountId} or ${transactions.counterAccountId} = ${query.accountId})`,
      );
    }
    const rows = await tx
      .select({
        id: transactions.id,
        date: sql<string>`${transactions.occurredOn}::text`,
        type: transactions.type,
        account: financialAccounts.name,
        category: transactionCategories.name,
        description: transactions.description,
        notes: transactions.notes,
        amount: transactions.amount,
        currency: transactions.currency,
        counter: counterAccounts.name,
        counterAmount: transactions.counterAmount,
        counterCurrency: transactions.counterCurrency,
        baseAmount: transactions.baseAmount,
        baseCurrency: transactions.baseCurrency,
        fxRate: transactions.fxRate,
        fxRateDate: sql<string | null>`${transactions.fxRateDate}::text`,
        fxSource: transactions.fxSource,
      })
      .from(transactions)
      .innerJoin(financialAccounts, eq(financialAccounts.id, transactions.accountId))
      .leftJoin(counterAccounts, eq(counterAccounts.id, transactions.counterAccountId))
      .leftJoin(transactionCategories, eq(transactionCategories.id, transactions.categoryId))
      .where(and(...where))
      // Rows written together (e.g. a debt payment and its interest) share a timestamp.
      .orderBy(asc(transactions.occurredOn), asc(transactions.createdAt), asc(transactions.id));
    const text = (v: string | null) => safeCsvText(v ?? '');
    const body = rows.map((r) => [
      r.date,
      r.type,
      text(r.account),
      text(r.category),
      text(r.description),
      text(r.notes),
      r.amount,
      r.currency,
      r.type === 'income' ? r.amount : toScale(dec(r.amount).negated()),
      text(r.counter),
      r.counterAmount ?? '',
      r.counterCurrency ?? '',
      r.baseAmount ?? '',
      r.baseCurrency,
      r.fxRate ?? '',
      r.fxRateDate ?? '',
      r.fxSource ?? '',
      r.id,
    ]);
    return {
      csv: toCsv([[...TRANSACTION_CSV_COLUMNS], ...body]),
      filename: `monvora-transactions-${today}.csv`,
    };
  });
}

/** Every row of a user-owned table, without the owner column or derived columns. */
async function dump(
  tx: AppTransaction,
  table: PgTable & { userId: PgColumn },
  order: PgColumn,
  userId: string,
) {
  const rows = (await tx
    .select()
    .from(table)
    .where(eq(table.userId, userId))
    .orderBy(asc(order))) as Record<string, unknown>[];
  return rows.map(({ userId: _owner, categoryKind: _derived, ...rest }) => rest);
}

/**
 * Everything the user owns, versioned and self-checking (see
 * `monvoraExportSchema`). Never includes credentials, tokens or user ids: the
 * user's identity lives in Supabase Auth, not here.
 */
export async function fullExport(
  db: AppDatabase,
  auth: AuthContext,
): Promise<{ body: MonvoraExport; filename: string }> {
  return withUser(db, auth, async (tx) => {
    const me = await loadMe(tx, auth);
    const u = auth.userId;
    const data = {
      accounts: await dump(tx, financialAccounts, financialAccounts.sortOrder, u),
      categories: await dump(tx, transactionCategories, transactionCategories.sortOrder, u),
      transactions: await dump(tx, transactions, transactions.occurredOn, u),
      budgets: await dump(tx, budgets, budgets.createdAt, u),
      budgetCategories: await dump(tx, budgetCategories, budgetCategories.budgetId, u),
      budgetLimits: await dump(tx, budgetLimits, budgetLimits.effectiveFrom, u),
      recurringRules: await dump(tx, recurringRules, recurringRules.createdAt, u),
      recurringOccurrences: await dump(
        tx,
        recurringOccurrences,
        recurringOccurrences.occurrenceDate,
        u,
      ),
      debtTerms: await dump(tx, debtTerms, debtTerms.accountId, u),
      debtPayments: await dump(tx, debtPayments, debtPayments.paidOn, u),
      savingsGoals: await dump(tx, savingsGoals, savingsGoals.createdAt, u),
      savingsContributions: await dump(
        tx,
        savingsContributions,
        savingsContributions.contributedOn,
        u,
      ),
      manualAssets: await dump(tx, manualAssets, manualAssets.name, u),
      assetValuations: await dump(tx, assetValuations, assetValuations.valuedOn, u),
      importProfiles: await dump(tx, importProfiles, importProfiles.name, u),
      importBatches: await dump(tx, importBatches, importBatches.createdAt, u),
    } as unknown as ExportData;
    const today = todayIn(me.profile.timezone);
    // Dates and timestamps become ISO strings, exactly as they are serialised.
    const plain = JSON.parse(JSON.stringify(data)) as ExportData;
    return {
      filename: `monvora-export-${today}.json`,
      body: {
        format: EXPORT_FORMAT,
        version: EXPORT_VERSION,
        exportedAt: new Date().toISOString(),
        schema: EXPORT_SCHEMA,
        profile: {
          displayName: me.profile.displayName,
          baseCurrency: me.profile.baseCurrency,
          numberLocale: me.profile.numberLocale,
          timezone: me.profile.timezone,
          weekStartsOn: me.profile.weekStartsOn,
        },
        preferences: {
          theme: me.preferences.theme,
          budgetAlertThreshold: me.preferences.budgetAlertThreshold,
          financialGoals: me.preferences.financialGoals,
          dashboard: me.preferences.dashboard,
        },
        data: plain,
        counts: Object.fromEntries(
          Object.entries(plain).map(([k, v]) => [k, (v as unknown[]).length]),
        ),
      },
    };
  });
}
