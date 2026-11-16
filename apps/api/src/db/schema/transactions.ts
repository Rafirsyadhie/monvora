import { sql } from 'drizzle-orm';
import { check, date, foreignKey, index, text, uuid } from 'drizzle-orm/pg-core';
import {
  app,
  categoryKind,
  currencyCode,
  currencyFormatCheck,
  fxRate,
  fxSource,
  money,
  ownerPolicy,
  timestamps,
  transactionType,
  version,
} from './_common.js';
import { financialAccounts } from './accounts.js';
import { transactionCategories } from './categories.js';
import { importBatches } from './imports.js';
import { userProfiles } from './profiles.js';

/**
 * Income, expense or transfer. `amount` is always positive; `type` gives the
 * direction. The original amount and currency are kept, along with the exact
 * rate used to convert to the user's base currency at write time.
 */
export const transactions = app.table(
  'transactions',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'cascade' }),
    type: transactionType().notNull(),

    accountId: uuid().notNull(),
    amount: money().notNull(),
    currency: currencyCode().notNull(),

    categoryId: uuid(),
    /** Derived from `type`; lets a foreign key enforce matching category kinds. */
    categoryKind: categoryKind().generatedAlwaysAs(
      sql`case "type" when 'income' then 'income'::app.category_kind when 'expense' then 'expense'::app.category_kind end`,
    ),

    /** Transfer destination and the amount it received (may differ across currencies). */
    counterAccountId: uuid(),
    counterAmount: money(),
    counterCurrency: currencyCode(),

    occurredOn: date({ mode: 'string' }).notNull(),
    description: text().notNull().default(''),
    notes: text(),

    /** Conversion snapshot. Null amount/rate means no rate was available. */
    baseCurrency: currencyCode().notNull(),
    baseAmount: money(),
    fxRate: fxRate(),
    fxSource: fxSource(),
    fxRateDate: date({ mode: 'string' }),

    /** The CSV import that added it, if any (so an import can be undone). */
    importBatchId: uuid(),

    version: version(),
    ...timestamps,
  },
  (t) => [
    // Ownership + currency integrity, enforced by the database itself.
    foreignKey({
      name: 'transactions_account_fk',
      columns: [t.accountId, t.userId, t.currency],
      foreignColumns: [financialAccounts.id, financialAccounts.userId, financialAccounts.currency],
    }),
    foreignKey({
      name: 'transactions_counter_account_fk',
      columns: [t.counterAccountId, t.userId, t.counterCurrency],
      foreignColumns: [financialAccounts.id, financialAccounts.userId, financialAccounts.currency],
    }),
    index('transactions_import_batch_idx')
      .on(t.importBatchId)
      .where(sql`${t.importBatchId} is not null`),
    foreignKey({
      name: 'transactions_import_batch_fk',
      columns: [t.importBatchId, t.userId],
      foreignColumns: [importBatches.id, importBatches.userId],
    }),
    foreignKey({
      name: 'transactions_category_fk',
      columns: [t.categoryId, t.userId, t.categoryKind],
      foreignColumns: [
        transactionCategories.id,
        transactionCategories.userId,
        transactionCategories.kind,
      ],
    }),

    check('transactions_amount_positive', sql`${t.amount} > 0`),
    check(
      'transactions_shape',
      sql`(
        ${t.type} = 'transfer'
        and ${t.counterAccountId} is not null
        and ${t.counterAmount} is not null and ${t.counterAmount} > 0
        and ${t.counterCurrency} is not null
        and ${t.counterAccountId} <> ${t.accountId}
        and ${t.categoryId} is null
      ) or (
        ${t.type} in ('income', 'expense')
        and ${t.counterAccountId} is null
        and ${t.counterAmount} is null
        and ${t.counterCurrency} is null
        and ${t.categoryId} is not null
      )`,
    ),
    check(
      'transactions_fx_complete',
      sql`(${t.baseAmount} is null) = (${t.fxRate} is null)
        and (${t.fxRate} is null) = (${t.fxSource} is null)
        and (${t.fxSource} is null) = (${t.fxRateDate} is null)`,
    ),
    check('transactions_fx_rate_positive', sql`${t.fxRate} is null or ${t.fxRate} > 0`),
    // Rates are automatic only (ECB); the retired 'manual' source is refused.
    check('transactions_fx_automatic', sql`${t.fxSource} is distinct from 'manual'`),
    check(
      'transactions_fx_identity',
      sql`${t.fxSource} is distinct from 'identity'
        or (${t.fxRate} = 1 and ${t.baseAmount} = ${t.amount} and ${t.currency} = ${t.baseCurrency})`,
    ),
    check('transactions_currency_format', currencyFormatCheck(t.currency)),
    check('transactions_base_currency_format', currencyFormatCheck(t.baseCurrency)),
    check('transactions_description_length', sql`char_length(${t.description}) <= 140`),
    check('transactions_notes_length', sql`${t.notes} is null or char_length(${t.notes}) <= 1000`),

    index('transactions_user_date_idx').on(t.userId, t.occurredOn.desc(), t.id.desc()),
    index('transactions_account_date_idx').on(t.accountId, t.occurredOn),
    index('transactions_counter_account_date_idx')
      .on(t.counterAccountId, t.occurredOn)
      .where(sql`${t.counterAccountId} is not null`),
    index('transactions_category_date_idx')
      .on(t.categoryId, t.occurredOn)
      .where(sql`${t.categoryId} is not null`),

    ownerPolicy(t.userId),
  ],
);
