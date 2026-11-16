import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { DailyChange } from '@monvora/finance';
import type { AppTransaction } from '../../db/client.js';
import {
  assetValuations,
  financialAccounts,
  manualAssets,
  transactions,
} from '../../db/schema/index.js';

export type AssetRow = typeof manualAssets.$inferSelect;
export type NewAsset = typeof manualAssets.$inferInsert;
export type ValuationRow = typeof assetValuations.$inferSelect;

/** The latest estimate, from a correlated subquery on the outer asset row. */
const latest = (column: 'value' | 'valued_on') =>
  sql<string>`(select v.${sql.raw(column)}${sql.raw(column === 'valued_on' ? '::text' : '::numeric(19,4)::text')}
    from app.asset_valuations v where v.asset_id = "manual_assets"."id"
    order by v.valued_on desc limit 1)`;

export interface AssetWithValue extends AssetRow {
  value: string;
  valuedOn: string;
}

export async function listAssets(tx: AppTransaction, userId: string, includeArchived: boolean) {
  const rows = await tx
    .select({ asset: manualAssets, value: latest('value'), valuedOn: latest('valued_on') })
    .from(manualAssets)
    .where(
      and(
        eq(manualAssets.userId, userId),
        includeArchived ? undefined : isNull(manualAssets.archivedAt),
      ),
    )
    .orderBy(asc(manualAssets.name));
  return rows.map((r): AssetWithValue => ({ ...r.asset, value: r.value, valuedOn: r.valuedOn }));
}

export async function findAsset(tx: AppTransaction, userId: string, id: string) {
  const [row] = await tx
    .select({ asset: manualAssets, value: latest('value'), valuedOn: latest('valued_on') })
    .from(manualAssets)
    .where(and(eq(manualAssets.userId, userId), eq(manualAssets.id, id)));
  return row
    ? ({ ...row.asset, value: row.value, valuedOn: row.valuedOn } as AssetWithValue)
    : undefined;
}

export async function insertAsset(tx: AppTransaction, values: NewAsset) {
  const [row] = await tx.insert(manualAssets).values(values).returning();
  return row!;
}

export async function updateAsset(
  tx: AppTransaction,
  userId: string,
  id: string,
  version: number,
  values: Partial<NewAsset>,
) {
  const [row] = await tx
    .update(manualAssets)
    .set({ ...values, version: sql`${manualAssets.version} + 1` })
    .where(
      and(
        eq(manualAssets.userId, userId),
        eq(manualAssets.id, id),
        eq(manualAssets.version, version),
      ),
    )
    .returning();
  return row;
}

export async function deleteAsset(tx: AppTransaction, userId: string, id: string) {
  const rows = await tx
    .delete(manualAssets)
    .where(and(eq(manualAssets.userId, userId), eq(manualAssets.id, id)))
    .returning({ id: manualAssets.id });
  return rows.length;
}

/** Adds an estimate; a second one on the same date replaces the first. */
export async function upsertValuation(
  tx: AppTransaction,
  values: { userId: string; assetId: string; value: string; valuedOn: string; note: string | null },
) {
  await tx
    .insert(assetValuations)
    .values(values)
    .onConflictDoUpdate({
      target: [assetValuations.assetId, assetValuations.valuedOn],
      set: { value: values.value, note: values.note },
    });
}

export async function valuationsFor(tx: AppTransaction, userId: string, assetIds: string[]) {
  if (assetIds.length === 0) return [];
  return tx
    .select()
    .from(assetValuations)
    .where(and(eq(assetValuations.userId, userId), inArray(assetValuations.assetId, assetIds)))
    .orderBy(desc(assetValuations.valuedOn));
}

export async function findValuation(tx: AppTransaction, userId: string, id: string) {
  const [row] = await tx
    .select()
    .from(assetValuations)
    .where(and(eq(assetValuations.userId, userId), eq(assetValuations.id, id)));
  return row;
}

export async function deleteValuation(tx: AppTransaction, userId: string, id: string) {
  await tx
    .delete(assetValuations)
    .where(and(eq(assetValuations.userId, userId), eq(assetValuations.id, id)));
}

/**
 * Each account's net change per day, from the ledger: income adds, expenses
 * and transfers out subtract, transfers in add what arrived.
 */
export async function dailyChanges(tx: AppTransaction, userId: string): Promise<DailyChange[]> {
  const own = await tx
    .select({
      accountId: transactions.accountId,
      date: sql<string>`${transactions.occurredOn}::text`,
      change: sql<string>`sum(case when ${transactions.type} = 'income' then ${transactions.amount} else -${transactions.amount} end)::numeric(19,4)::text`,
    })
    .from(transactions)
    .where(eq(transactions.userId, userId))
    .groupBy(transactions.accountId, transactions.occurredOn);
  const incoming = await tx
    .select({
      accountId: sql<string>`${transactions.counterAccountId}`,
      date: sql<string>`${transactions.occurredOn}::text`,
      change: sql<string>`sum(${transactions.counterAmount})::numeric(19,4)::text`,
    })
    .from(transactions)
    .where(and(eq(transactions.userId, userId), eq(transactions.type, 'transfer')))
    .groupBy(transactions.counterAccountId, transactions.occurredOn);
  return [...own, ...incoming];
}

/** An active estimated asset with this name (case-insensitive), if any. */
export async function assetNamed(tx: AppTransaction, userId: string, name: string) {
  const [row] = await tx
    .select({ name: manualAssets.name })
    .from(manualAssets)
    .where(
      and(
        eq(manualAssets.userId, userId),
        isNull(manualAssets.archivedAt),
        sql`lower(${manualAssets.name}) = lower(${name})`,
      ),
    )
    .limit(1);
  return row?.name ?? null;
}

/** An active account with this name (case-insensitive), if any: the same thing mustn't count twice. */
export async function accountNamed(tx: AppTransaction, userId: string, name: string) {
  const [row] = await tx
    .select({ name: financialAccounts.name })
    .from(financialAccounts)
    .where(
      and(
        eq(financialAccounts.userId, userId),
        isNull(financialAccounts.archivedAt),
        sql`lower(${financialAccounts.name}) = lower(${name})`,
      ),
    )
    .limit(1);
  return row?.name ?? null;
}
