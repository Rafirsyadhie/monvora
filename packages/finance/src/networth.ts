import type { AccountClass, IsoDate } from '@monvora/shared';
import { Dec, toScale, type Decimal } from './decimal.js';
import { convertAmount } from './fx.js';

export interface SeriesAccount {
  id: string;
  class: AccountClass;
  currency: string;
  /** Signed: negative for money owed. */
  openingBalance: string;
  /** The opening balance counts from this date on. */
  openingDate: IsoDate;
  /** Archived on this date: counted only on earlier dates. */
  until?: IsoDate | null;
}

/** The net effect of one day's transactions on one account (signed). */
export interface DailyChange {
  accountId: string;
  date: IsoDate;
  change: string;
}

export interface SeriesAsset {
  id: string;
  currency: string;
  /** Estimated values; the latest one on or before a date applies. */
  valuations: { valuedOn: IsoDate; value: string }[];
  /** Archived (sold, given away) on this date: counted only on earlier dates. */
  until?: IsoDate | null;
}

export interface NetWorthPoint {
  date: IsoDate;
  assets: string;
  /** Negative: what's owed. */
  liabilities: string;
  net: string;
  /** Items left out because no exchange rate was available for that date. */
  missingRates: number;
}

/** An account's balance at the end of `date`, in its own currency. */
export function balanceOn(
  account: SeriesAccount,
  changes: readonly DailyChange[],
  date: IsoDate,
): Decimal {
  let balance: Decimal = new Dec(account.openingDate <= date ? account.openingBalance : '0');
  for (const c of changes) {
    if (c.accountId === account.id && c.date <= date) balance = balance.plus(c.change);
  }
  return balance;
}

/** An estimated asset's value on `date`: its latest valuation on or before it, or null if none yet. */
export function valueOn(asset: SeriesAsset, date: IsoDate): string | null {
  let latest: { valuedOn: IsoDate; value: string } | null = null;
  for (const v of asset.valuations) {
    if (v.valuedOn <= date && (!latest || v.valuedOn > latest.valuedOn)) latest = v;
  }
  return latest?.value ?? null;
}

/**
 * Net worth on each date, in the base currency: account balances from the
 * ledger plus estimated assets, converted at each date's rate. Items without
 * a rate are left out and counted, never guessed.
 */
export function netWorthSeries(input: {
  dates: readonly IsoDate[];
  accounts: readonly SeriesAccount[];
  changes: readonly DailyChange[];
  assets: readonly SeriesAsset[];
  /** Units of the base currency per unit of `currency` on `date` ("1" for the base itself). */
  rateFor: (currency: string, date: IsoDate) => string | null;
}): NetWorthPoint[] {
  return input.dates.map((date) => {
    let assets: Decimal = new Dec(0);
    let liabilities: Decimal = new Dec(0);
    let missingRates = 0;
    for (const account of input.accounts) {
      if (account.until && date >= account.until) continue;
      const balance = balanceOn(account, input.changes, date);
      if (balance.isZero()) continue;
      const rate = input.rateFor(account.currency, date);
      if (!rate) {
        missingRates += 1;
        continue;
      }
      const base = new Dec(convertAmount(toScale(balance), rate));
      if (account.class === 'asset') assets = assets.plus(base);
      else liabilities = liabilities.plus(base);
    }
    for (const asset of input.assets) {
      if (asset.until && date >= asset.until) continue;
      const value = valueOn(asset, date);
      if (value === null) continue;
      const rate = input.rateFor(asset.currency, date);
      if (!rate) {
        missingRates += 1;
        continue;
      }
      assets = assets.plus(convertAmount(value, rate));
    }
    return {
      date,
      assets: toScale(assets),
      liabilities: toScale(liabilities),
      net: toScale(assets.plus(liabilities)),
      missingRates,
    };
  });
}
