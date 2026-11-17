import { z } from 'zod';
import type { CurrencyCode } from './currency.js';
import { isoDateSchema } from './date-schema.js';
import type { AccountKind } from './enums.js';
import { currencyCode, nonNegativeAmount } from './money.js';

/** Things owned that aren't accounts: their value is an estimate the person updates. */
export const ASSET_CATEGORIES = ['real_estate', 'vehicle', 'valuables', 'other'] as const;
export type AssetCategory = (typeof ASSET_CATEGORIES)[number];

export const ASSET_CATEGORY_LABELS: Record<AssetCategory, string> = {
  real_estate: 'Property',
  vehicle: 'Vehicle',
  valuables: 'Valuables',
  other: 'Other asset',
};

const name = z
  .string()
  .trim()
  .min(1, 'Give the asset a name.')
  .max(60, 'Use 60 characters or fewer.');
const notes = z.string().trim().max(1000, 'Use 1000 characters or fewer.').nullable().optional();

export const createAssetSchema = z
  .object({
    name,
    category: z.enum(ASSET_CATEGORIES),
    /** Defaults to the base currency. Can't change later. */
    currency: currencyCode.optional(),
    value: nonNegativeAmount,
    valuedOn: isoDateSchema,
    includeInNetWorth: z.boolean().default(true),
    notes,
  })
  .strict();
export type CreateAssetInput = z.infer<typeof createAssetSchema>;

export const updateAssetSchema = z
  .object({
    name: name.optional(),
    category: z.enum(ASSET_CATEGORIES).optional(),
    includeInNetWorth: z.boolean().optional(),
    notes,
    version: z.number().int().positive(),
  })
  .strict();
export type UpdateAssetInput = z.infer<typeof updateAssetSchema>;

/** A new estimate; a second one on the same date replaces the first. */
export const valuationSchema = z
  .object({
    value: nonNegativeAmount,
    valuedOn: isoDateSchema,
    note: z.string().trim().max(140, 'Use 140 characters or fewer.').optional(),
  })
  .strict();
export type ValuationInput = z.infer<typeof valuationSchema>;

export interface ValuationDto {
  id: string;
  value: string;
  valuedOn: string;
  note: string | null;
}

export interface AssetDto {
  id: string;
  name: string;
  category: AssetCategory;
  currency: CurrencyCode;
  /** The latest estimate. */
  value: string;
  valuedOn: string;
  /** In the base currency at today's rate; null if no rate. */
  baseValue: string | null;
  includeInNetWorth: boolean;
  notes: string | null;
  archivedAt: string | null;
  version: number;
}

export interface AssetDetail extends AssetDto {
  valuations: ValuationDto[];
}

export interface NetWorthItem {
  id: string;
  name: string;
  /** Accounts hold real balances; manual assets are estimates. */
  source: 'account' | 'estimate';
  kind: AccountKind | AssetCategory;
  currency: CurrencyCode;
  /** Signed; negative when owed. */
  value: string;
  baseValue: string | null;
  /** Estimates only: when the value was last updated. */
  valuedOn: string | null;
}

export interface NetWorthGroup {
  key: 'cash' | 'savings' | 'investments' | 'other_accounts' | 'estimates' | 'owed';
  label: string;
  total: string;
  items: NetWorthItem[];
}

export interface NetWorthPointDto {
  /** Month end (or today for the current month). */
  date: string;
  assets: string;
  liabilities: string;
  net: string;
  missingRates: number;
}

/** A change in net worth since an earlier date. */
export interface NetWorthChange {
  amount: string;
  /** The earlier date compared with (a month end). */
  from: string;
}

export interface NetWorthDto {
  currency: CurrencyCode;
  today: string;
  /** The first day anything was recorded; history starts here. Null if nothing yet. */
  since: string | null;
  /** Account assets + estimated assets. */
  assets: string;
  /** Negative: what's owed. */
  liabilities: string;
  net: string;
  /** The part of `assets` held in accounts (real balances). */
  inAccounts: string;
  /** The estimated part of `assets`. */
  estimated: string;
  rateDate: string | null;
  /** Items left out of today's totals for lack of an exchange rate. */
  unconvertedCount: number;
  groups: NetWorthGroup[];
  /**
   * Month ends of the last 12 months (from the first with anything recorded),
   * oldest first, ending with today.
   */
  history: NetWorthPointDto[];
  /** Null when nothing was recorded yet at that point. */
  change: {
    month: NetWorthChange | null;
    year: NetWorthChange | null;
  };
}

/** Today's net worth for the Overview. */
export interface NetWorthSnapshot {
  currency: CurrencyCode;
  assets: string;
  liabilities: string;
  net: string;
  /** The part of `assets` held in accounts (real balances). */
  inAccounts: string;
  /** The estimated part of `assets`. */
  estimated: string;
  estimateCount: number;
  unconvertedCount: number;
  rateDate: string | null;
  /** Since last month's end; null if nothing was recorded yet then. */
  change: NetWorthChange | null;
  /** Month ends of the last year (from the first with records) and today, oldest first. */
  trend: { date: string; net: string }[];
}
