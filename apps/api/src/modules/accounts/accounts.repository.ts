import type { AppTransaction } from '../../db/client.js';
import { financialAccounts } from '../../db/schema/index.js';

export type AccountRow = typeof financialAccounts.$inferSelect;
export type NewAccount = typeof financialAccounts.$inferInsert;

export async function insertAccount(tx: AppTransaction, values: NewAccount): Promise<AccountRow> {
  const [row] = await tx.insert(financialAccounts).values(values).returning();
  if (!row) throw new Error('Account insert returned no row');
  return row;
}
