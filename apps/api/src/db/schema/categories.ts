import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { NIL_UUID, app, categoryKind, ownerPolicy, timestamps, version } from './_common.js';
import { userProfiles } from './profiles.js';

/**
 * Income and expense categories, owned per user (defaults are copied in at
 * onboarding so they can be renamed or archived). One level of nesting.
 */
export const transactionCategories = app.table(
  'transaction_categories',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'cascade' }),
    kind: categoryKind().notNull(),
    name: text().notNull(),
    parentId: uuid(),
    /** Stable key of a built-in default (e.g. `groceries`); null for custom ones. */
    systemKey: text(),
    color: text(),
    icon: text(),
    sortOrder: integer().notNull().default(0),
    archivedAt: timestamp({ withTimezone: true }),
    version: version(),
    ...timestamps,
  },
  (t) => [
    unique('transaction_categories_id_user_kind_key').on(t.id, t.userId, t.kind),
    // A parent must belong to the same user and be of the same kind.
    foreignKey({
      name: 'transaction_categories_parent_fk',
      columns: [t.parentId, t.userId, t.kind],
      foreignColumns: [t.id, t.userId, t.kind],
    }),
    index('transaction_categories_user_idx').on(t.userId),
    uniqueIndex('transaction_categories_user_active_name_key')
      .on(t.userId, t.kind, sql`coalesce(${t.parentId}, ${NIL_UUID})`, sql`lower(${t.name})`)
      .where(sql`${t.archivedAt} is null`),
    uniqueIndex('transaction_categories_user_system_key')
      .on(t.userId, t.systemKey)
      .where(sql`${t.systemKey} is not null`),
    check('transaction_categories_name_length', sql`char_length(${t.name}) between 1 and 40`),
    check('transaction_categories_not_own_parent', sql`${t.parentId} is distinct from ${t.id}`),
    ownerPolicy(t.userId),
  ],
);
