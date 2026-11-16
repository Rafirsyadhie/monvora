import { sql } from 'drizzle-orm';
import {
  check,
  date,
  foreignKey,
  index,
  numeric,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  accountKind,
  app,
  currencyCode,
  money,
  ownerPolicy,
  timestamps,
  version,
} from './_common.js';
import { financialAccounts } from './accounts.js';
import { userProfiles } from './profiles.js';
import { transactions } from './transactions.js';

/**
 * The terms of a debt, attached to one liability account (credit card,
 * paylater, loan). The account's balance is the outstanding amount; these
 * columns add what a statement says. Every term is optional.
 */
export const debtTerms = app.table(
  'debt_terms',
  {
    accountId: uuid().primaryKey(),
    userId: uuid()
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'cascade' }),
    /** Part of the foreign key, so terms can only attach to a liability account. */
    accountKind: accountKind().notNull(),
    lender: text(),
    /** Annual percentage rate, e.g. 21.0000 for 21% a year. */
    interestRate: numeric({ precision: 7, scale: 4 }),
    minimumPayment: money(),
    dueDay: smallint(),
    originalAmount: money(),
    startDate: date({ mode: 'string' }),
    notes: text(),
    version: version(),
    ...timestamps,
  },
  (t) => [
    foreignKey({
      name: 'debt_terms_account_fk',
      columns: [t.accountId, t.userId, t.accountKind],
      foreignColumns: [financialAccounts.id, financialAccounts.userId, financialAccounts.kind],
    }).onDelete('cascade'),
    check(
      'debt_terms_liability_kind',
      sql`${t.accountKind} in ('credit_card', 'paylater', 'loan', 'other_liability')`,
    ),
    check(
      'debt_terms_rate_range',
      sql`${t.interestRate} is null or (${t.interestRate} >= 0 and ${t.interestRate} < 1000)`,
    ),
    check(
      'debt_terms_minimum_positive',
      sql`${t.minimumPayment} is null or ${t.minimumPayment} > 0`,
    ),
    check('debt_terms_due_day', sql`${t.dueDay} is null or ${t.dueDay} between 1 and 31`),
    check(
      'debt_terms_original_positive',
      sql`${t.originalAmount} is null or ${t.originalAmount} > 0`,
    ),
    check('debt_terms_lender_length', sql`${t.lender} is null or char_length(${t.lender}) <= 80`),
    check('debt_terms_notes_length', sql`${t.notes} is null or char_length(${t.notes}) <= 1000`),
    ownerPolicy(t.userId),
  ],
);

/**
 * A payment recorded with "Record payment": the transfer into the debt, plus
 * the expenses that hold its interest and fee parts. Deleting the transfer
 * removes the record; the split stays visible in the ledger otherwise.
 */
export const debtPayments = app.table(
  'debt_payments',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'cascade' }),
    accountId: uuid().notNull(),
    currency: currencyCode().notNull(),
    transferTransactionId: uuid()
      .notNull()
      .references(() => transactions.id, { onDelete: 'cascade' }),
    interestTransactionId: uuid().references(() => transactions.id, { onDelete: 'set null' }),
    feeTransactionId: uuid().references(() => transactions.id, { onDelete: 'set null' }),
    paidOn: date({ mode: 'string' }).notNull(),
    total: money().notNull(),
    interest: money().notNull().default('0'),
    fees: money().notNull().default('0'),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'debt_payments_account_fk',
      columns: [t.accountId, t.userId, t.currency],
      foreignColumns: [financialAccounts.id, financialAccounts.userId, financialAccounts.currency],
    }).onDelete('cascade'),
    unique('debt_payments_transfer_key').on(t.transferTransactionId),
    index('debt_payments_account_idx').on(t.accountId, t.paidOn),
    check('debt_payments_total_positive', sql`${t.total} > 0`),
    check(
      'debt_payments_split',
      sql`${t.interest} >= 0 and ${t.fees} >= 0 and ${t.interest} + ${t.fees} <= ${t.total}`,
    ),
    ownerPolicy(t.userId),
  ],
);
