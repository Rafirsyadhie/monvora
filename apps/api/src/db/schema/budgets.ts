import { sql } from 'drizzle-orm';
import {
  check,
  date,
  foreignKey,
  index,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  app,
  budgetPeriod,
  categoryKind,
  currencyCode,
  currencyFormatCheck,
  money,
  ownerPolicy,
  timestamps,
  version,
} from './_common.js';
import { transactionCategories } from './categories.js';
import { userProfiles } from './profiles.js';

/**
 * A spending plan over one or more expense categories. Recurring budgets
 * (week, month, year) follow the calendar from `start_date`; a custom budget
 * covers one date range. Spending is always computed from transactions.
 */
export const budgets = app.table(
  'budgets',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    period: budgetPeriod().notNull(),
    /** First day of the first period (recurring), or of the range (custom). */
    startDate: date({ mode: 'string' }).notNull(),
    /** Last day of a custom range; null for recurring budgets. */
    endDate: date({ mode: 'string' }),
    currency: currencyCode().notNull(),
    /** Percent of the limit at which the budget counts as near its limit. */
    alertThreshold: smallint().notNull().default(80),
    archivedAt: timestamp({ withTimezone: true }),
    version: version(),
    ...timestamps,
  },
  (t) => [
    unique('budgets_id_user_key').on(t.id, t.userId),
    index('budgets_user_idx').on(t.userId),
    uniqueIndex('budgets_user_name_key').on(t.userId, sql`lower(${t.name})`),
    check('budgets_name_length', sql`char_length(${t.name}) between 1 and 60`),
    check('budgets_custom_has_end', sql`(${t.period} = 'custom') = (${t.endDate} is not null)`),
    check('budgets_range_order', sql`${t.endDate} is null or ${t.endDate} >= ${t.startDate}`),
    check('budgets_alert_threshold', sql`${t.alertThreshold} between 50 and 100`),
    check('budgets_currency_format', currencyFormatCheck(t.currency)),
    ownerPolicy(t.userId),
  ],
);

/**
 * The expense categories a budget covers. A parent category includes its
 * subcategories. Categories in use by a budget can't be deleted (archive them).
 */
export const budgetCategories = app.table(
  'budget_categories',
  {
    budgetId: uuid().notNull(),
    userId: uuid()
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'cascade' }),
    categoryId: uuid().notNull(),
    /** Always 'expense'; part of the foreign key so income categories are refused. */
    categoryKind: categoryKind().notNull().default('expense'),
  },
  (t) => [
    primaryKey({ columns: [t.budgetId, t.categoryId] }),
    foreignKey({
      name: 'budget_categories_budget_fk',
      columns: [t.budgetId, t.userId],
      foreignColumns: [budgets.id, budgets.userId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'budget_categories_category_fk',
      columns: [t.categoryId, t.userId, t.categoryKind],
      foreignColumns: [
        transactionCategories.id,
        transactionCategories.userId,
        transactionCategories.kind,
      ],
    }),
    check('budget_categories_expense_only', sql`${t.categoryKind} = 'expense'`),
    index('budget_categories_category_idx').on(t.categoryId),
    ownerPolicy(t.userId),
  ],
);

/**
 * A budget's limit over time. A period uses the latest limit that took effect
 * on or before the period's first day, so changing a limit never rewrites
 * the results of earlier periods.
 */
export const budgetLimits = app.table(
  'budget_limits',
  {
    id: uuid().primaryKey().defaultRandom(),
    budgetId: uuid().notNull(),
    userId: uuid()
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'cascade' }),
    effectiveFrom: date({ mode: 'string' }).notNull(),
    amount: money().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'budget_limits_budget_fk',
      columns: [t.budgetId, t.userId],
      foreignColumns: [budgets.id, budgets.userId],
    }).onDelete('cascade'),
    unique('budget_limits_budget_effective_key').on(t.budgetId, t.effectiveFrom),
    check('budget_limits_amount_positive', sql`${t.amount} > 0`),
    ownerPolicy(t.userId),
  ],
);
