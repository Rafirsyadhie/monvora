import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  accountKind,
  app,
  currencyCode,
  currencyFormatCheck,
  money,
  ownerPolicy,
  timestamps,
  version,
} from './_common.js';
import { userProfiles } from './profiles.js';

/**
 * A place money lives (cash, bank, e-wallet…) or is owed (credit card, loan).
 * Balances are never stored: they are derived from the opening balance and
 * transactions. Liability accounts carry negative balances.
 */
export const financialAccounts = app.table(
  'financial_accounts',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    kind: accountKind().notNull(),
    currency: currencyCode().notNull(),
    openingBalance: money().notNull().default('0'),
    openingDate: date({ mode: 'string' })
      .notNull()
      .default(sql`current_date`),
    institution: text(),
    color: text(),
    includeInNetWorth: boolean().notNull().default(true),
    sortOrder: integer().notNull().default(0),
    archivedAt: timestamp({ withTimezone: true }),
    version: version(),
    ...timestamps,
  },
  (t) => [
    // Target of composite foreign keys from transactions: guarantees a
    // transaction's account belongs to the same user and shares its currency.
    unique('financial_accounts_id_user_currency_key').on(t.id, t.userId, t.currency),
    // Target for debt terms: they can only belong to a liability account.
    unique('financial_accounts_id_user_kind_key').on(t.id, t.userId, t.kind),
    index('financial_accounts_user_idx').on(t.userId),
    uniqueIndex('financial_accounts_user_active_name_key')
      .on(t.userId, sql`lower(${t.name})`)
      .where(sql`${t.archivedAt} is null`),
    check('financial_accounts_name_length', sql`char_length(${t.name}) between 1 and 60`),
    check(
      'financial_accounts_institution_length',
      sql`${t.institution} is null or char_length(${t.institution}) <= 80`,
    ),
    check('financial_accounts_currency_format', currencyFormatCheck(t.currency)),
    ownerPolicy(t.userId),
  ],
);
