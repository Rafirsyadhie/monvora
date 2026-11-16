import { sql } from 'drizzle-orm';
import {
  boolean,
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
import { ASSET_CATEGORIES } from '@monvora/shared';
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

export const assetCategory = app.enum('asset_category', ASSET_CATEGORIES);

/**
 * Things owned that aren't accounts (a house, a car, jewellery). Their value
 * is an estimate the person updates, kept apart from real account balances.
 */
export const manualAssets = app.table(
  'manual_assets',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    category: assetCategory().notNull(),
    currency: currencyCode().notNull(),
    includeInNetWorth: boolean().notNull().default(true),
    notes: text(),
    archivedAt: timestamp({ withTimezone: true }),
    version: version(),
    ...timestamps,
  },
  (t) => [
    unique('manual_assets_id_user_key').on(t.id, t.userId),
    index('manual_assets_user_idx').on(t.userId),
    uniqueIndex('manual_assets_user_active_name_key')
      .on(t.userId, sql`lower(${t.name})`)
      .where(sql`${t.archivedAt} is null`),
    check('manual_assets_name_length', sql`char_length(${t.name}) between 1 and 60`),
    check('manual_assets_notes_length', sql`${t.notes} is null or char_length(${t.notes}) <= 1000`),
    check('manual_assets_currency_format', currencyFormatCheck(t.currency)),
    ownerPolicy(t.userId),
  ],
);

/** An estimate of an asset's value on a date. The latest one on or before a date applies. */
export const assetValuations = app.table(
  'asset_valuations',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid()
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'cascade' }),
    assetId: uuid().notNull(),
    value: money().notNull(),
    valuedOn: date({ mode: 'string' }).notNull(),
    note: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'asset_valuations_asset_fk',
      columns: [t.assetId, t.userId],
      foreignColumns: [manualAssets.id, manualAssets.userId],
    }).onDelete('cascade'),
    unique('asset_valuations_asset_date_key').on(t.assetId, t.valuedOn),
    check('asset_valuations_value_not_negative', sql`${t.value} >= 0`),
    check('asset_valuations_note_length', sql`${t.note} is null or char_length(${t.note}) <= 140`),
    ownerPolicy(t.userId),
  ],
);
