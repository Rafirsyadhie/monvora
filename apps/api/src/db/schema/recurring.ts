import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { OCCURRENCE_STATUSES, RECURRENCE_FREQUENCIES, RECURRING_STATUSES } from '@monvora/shared';
import {
  app,
  categoryKind,
  currencyCode,
  money,
  ownerPolicy,
  timestamps,
  transactionType,
  version,
} from './_common.js';
import { financialAccounts } from './accounts.js';
import { transactionCategories } from './categories.js';
import { userProfiles } from './profiles.js';
import { transactions } from './transactions.js';

export const recurrenceFrequency = app.enum('recurrence_frequency', RECURRENCE_FREQUENCIES);
export const recurringStatus = app.enum('recurring_status', RECURRING_STATUSES);
export const occurrenceStatus = app.enum('occurrence_status', OCCURRENCE_STATUSES);

/**
 * A transaction template plus a schedule. The same ownership and shape rules
 * as transactions apply: accounts and category belong to the user, currencies
 * match the accounts, and the category matches the type.
 */
export const recurringRules = app.table(
  'recurring_rules',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'cascade' }),
    type: transactionType().notNull(),
    accountId: uuid().notNull(),
    currency: currencyCode().notNull(),
    categoryId: uuid(),
    categoryKind: categoryKind().generatedAlwaysAs(
      sql`case "type" when 'income' then 'income'::app.category_kind when 'expense' then 'expense'::app.category_kind end`,
    ),
    counterAccountId: uuid(),
    counterCurrency: currencyCode(),
    /** Across currencies, what arrives each time; null within one currency. */
    counterAmount: money(),
    amount: money().notNull(),
    description: text().notNull().default(''),
    notes: text(),

    frequency: recurrenceFrequency().notNull(),
    interval: smallint().notNull().default(1),
    startDate: date({ mode: 'string' }).notNull(),
    endDate: date({ mode: 'string' }),
    confirmFirst: boolean().notNull().default(false),
    status: recurringStatus().notNull().default('active'),
    /** The next scheduled date not yet handled; null once ended. */
    nextDate: date({ mode: 'string' }),
    version: version(),
    ...timestamps,
  },
  (t) => [
    unique('recurring_rules_id_user_key').on(t.id, t.userId),
    foreignKey({
      name: 'recurring_rules_account_fk',
      columns: [t.accountId, t.userId, t.currency],
      foreignColumns: [financialAccounts.id, financialAccounts.userId, financialAccounts.currency],
    }),
    foreignKey({
      name: 'recurring_rules_counter_account_fk',
      columns: [t.counterAccountId, t.userId, t.counterCurrency],
      foreignColumns: [financialAccounts.id, financialAccounts.userId, financialAccounts.currency],
    }),
    foreignKey({
      name: 'recurring_rules_category_fk',
      columns: [t.categoryId, t.userId, t.categoryKind],
      foreignColumns: [
        transactionCategories.id,
        transactionCategories.userId,
        transactionCategories.kind,
      ],
    }),
    check('recurring_rules_amount_positive', sql`${t.amount} > 0`),
    check(
      'recurring_rules_counter_amount_positive',
      sql`${t.counterAmount} is null or ${t.counterAmount} > 0`,
    ),
    check(
      'recurring_rules_shape',
      sql`(
        ${t.type} = 'transfer'
        and ${t.counterAccountId} is not null
        and ${t.counterCurrency} is not null
        and ${t.counterAccountId} <> ${t.accountId}
        and ${t.categoryId} is null
      ) or (
        ${t.type} in ('income', 'expense')
        and ${t.counterAccountId} is null
        and ${t.counterCurrency} is null
        and ${t.counterAmount} is null
        and ${t.categoryId} is not null
      )`,
    ),
    check('recurring_rules_interval_range', sql`${t.interval} between 1 and 99`),
    check(
      'recurring_rules_end_after_start',
      sql`${t.endDate} is null or ${t.endDate} >= ${t.startDate}`,
    ),
    check('recurring_rules_description_length', sql`char_length(${t.description}) <= 140`),
    check(
      'recurring_rules_notes_length',
      sql`${t.notes} is null or char_length(${t.notes}) <= 1000`,
    ),
    index('recurring_rules_user_idx').on(t.userId),
    index('recurring_rules_due_idx').on(t.status, t.nextDate),
    ownerPolicy(t.userId),
  ],
);

/**
 * Each scheduled date of a rule, recorded once. The unique (rule, date) key is
 * the idempotency guard: the daily cron and the catch-up on load can both run,
 * even twice, and a date is still posted at most once.
 */
export const recurringOccurrences = app.table(
  'recurring_occurrences',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'cascade' }),
    ruleId: uuid().notNull(),
    occurrenceDate: date({ mode: 'string' }).notNull(),
    status: occurrenceStatus().notNull(),
    /** Set when posted; cleared if the transaction is deleted later (the date isn't posted again). */
    transactionId: uuid().references(() => transactions.id, { onDelete: 'set null' }),
    reason: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    foreignKey({
      name: 'recurring_occurrences_rule_fk',
      columns: [t.ruleId, t.userId],
      foreignColumns: [recurringRules.id, recurringRules.userId],
    }).onDelete('cascade'),
    unique('recurring_occurrences_rule_date_key').on(t.ruleId, t.occurrenceDate),
    index('recurring_occurrences_user_status_idx').on(t.userId, t.status),
    index('recurring_occurrences_transaction_idx').on(t.transactionId),
    check(
      'recurring_occurrences_reason_length',
      sql`${t.reason} is null or char_length(${t.reason}) <= 300`,
    ),
    ownerPolicy(t.userId),
  ],
);
