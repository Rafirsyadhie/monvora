import { DEFAULT_CATEGORIES } from '@monvora/shared';
import type { AppTransaction } from '../../db/client.js';
import { transactionCategories } from '../../db/schema/index.js';

/** Copies the default categories to a user. Idempotent (unique per user + system key). */
export async function insertDefaultCategories(tx: AppTransaction, userId: string): Promise<void> {
  await tx
    .insert(transactionCategories)
    .values(
      DEFAULT_CATEGORIES.map((c, index) => ({
        userId,
        kind: c.kind,
        name: c.name,
        systemKey: c.key,
        sortOrder: index,
      })),
    )
    .onConflictDoNothing();
}
