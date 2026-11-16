import { sql } from 'drizzle-orm';
import {
  check,
  date,
  foreignKey,
  index,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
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
 * A savings goal earmarks part of the money the user already has. It is not
 * an account: contributions move no money and never change balances or net
 * worth. Amounts are in the base currency.
 */
export const savingsGoals = app.table(
  'savings_goals',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    targetAmount: money().notNull(),
    currency: currencyCode().notNull(),
    targetDate: date({ mode: 'string' }),
    notes: text(),
    /** When what's set aside first reached the target (cleared if it drops below). */
    achievedAt: timestamp({ withTimezone: true }),
    archivedAt: timestamp({ withTimezone: true }),
    version: version(),
    ...timestamps,
  },
  (t) => [
    unique('savings_goals_id_user_key').on(t.id, t.userId),
    index('savings_goals_user_idx').on(t.userId),
    uniqueIndex('savings_goals_user_active_name_key')
      .on(t.userId, sql`lower(${t.name})`)
      .where(sql`${t.archivedAt} is null`),
    check('savings_goals_name_length', sql`char_length(${t.name}) between 1 and 60`),
    check('savings_goals_target_positive', sql`${t.targetAmount} > 0`),
    check('savings_goals_notes_length', sql`${t.notes} is null or char_length(${t.notes}) <= 1000`),
    check('savings_goals_currency_format', currencyFormatCheck(t.currency)),
    ownerPolicy(t.userId),
  ],
);

/** Money set aside for a goal (positive) or taken back (negative). */
export const savingsContributions = app.table(
  'savings_contributions',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'cascade' }),
    goalId: uuid().notNull(),
    amount: money().notNull(),
    contributedOn: date({ mode: 'string' }).notNull(),
    note: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'savings_contributions_goal_fk',
      columns: [t.goalId, t.userId],
      foreignColumns: [savingsGoals.id, savingsGoals.userId],
    }).onDelete('cascade'),
    index('savings_contributions_goal_idx').on(t.goalId, t.contributedOn),
    check('savings_contributions_not_zero', sql`${t.amount} <> 0`),
    check(
      'savings_contributions_note_length',
      sql`${t.note} is null or char_length(${t.note}) <= 140`,
    ),
    ownerPolicy(t.userId),
  ],
);
