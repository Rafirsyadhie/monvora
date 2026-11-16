import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type { ImportMapping } from '@monvora/shared';
import { app, currencyCode, ownerPolicy, timestamps, version } from './_common.js';
import { financialAccounts } from './accounts.js';
import { userProfiles } from './profiles.js';

/** A saved column mapping for one bank's CSV export. */
export const importProfiles = app.table(
  'import_profiles',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    /** Validated by `importMappingSchema` on every write. */
    mapping: jsonb().$type<ImportMapping>().notNull(),
    version: version(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('import_profiles_user_name_key').on(t.userId, sql`lower(${t.name})`),
    check('import_profiles_name_length', sql`char_length(${t.name}) between 1 and 60`),
    ownerPolicy(t.userId),
  ],
);

/**
 * One confirmed CSV import: which file, into which account, how many rows.
 * Its transactions point back to it, so the whole import can be undone.
 */
export const importBatches = app.table(
  'import_batches',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'cascade' }),
    accountId: uuid().notNull(),
    currency: currencyCode().notNull(),
    fileName: text().notNull().default(''),
    /** Data rows in the file (blank rows not counted). */
    rowCount: integer().notNull(),
    importedCount: integer().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('import_batches_id_user_key').on(t.id, t.userId),
    foreignKey({
      name: 'import_batches_account_fk',
      columns: [t.accountId, t.userId, t.currency],
      foreignColumns: [financialAccounts.id, financialAccounts.userId, financialAccounts.currency],
    }).onDelete('cascade'),
    index('import_batches_user_idx').on(t.userId, t.createdAt),
    check(
      'import_batches_counts',
      sql`${t.importedCount} > 0 and ${t.importedCount} <= ${t.rowCount}`,
    ),
    check('import_batches_file_name_length', sql`char_length(${t.fileName}) <= 200`),
    ownerPolicy(t.userId),
  ],
);
