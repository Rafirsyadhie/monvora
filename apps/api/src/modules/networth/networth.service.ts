import {
  addMonths,
  endOfMonth,
  startOfMonth,
  todayIn,
  type AccountDto,
  type AccountKind,
  type AssetDetail,
  type AssetDto,
  type CreateAssetInput,
  type CurrencyCode,
  type NetWorthDto,
  type NetWorthGroup,
  type NetWorthItem,
  type NetWorthSnapshot,
  type UpdateAssetInput,
  type ValuationInput,
} from '@monvora/shared';
import {
  convertAmount,
  crossRate,
  dec,
  netWorthSeries,
  toScale,
  type DailyChange,
  type NetWorthPoint,
  type SeriesAccount,
  type SeriesAsset,
} from '@monvora/finance';
import type { AuthContext } from '../../auth/types.js';
import type { AppDatabase, AppTransaction } from '../../db/client.js';
import { withUser } from '../../db/rls.js';
import { withUniqueGuard } from '../../http/db-errors.js';
import { AppError } from '../../http/errors.js';
import * as accountsRepo from '../accounts/accounts.repository.js';
import { toAccountDto } from '../accounts/accounts.service.js';
import type { RateService } from '../exchange-rates/rates.service.js';
import { loadMe } from '../me/me.service.js';
import * as repo from './networth.repository.js';

const DUPLICATE_NAME = 'You already have an asset with this name.';

function fieldError(path: string, message: string): never {
  throw new AppError('VALIDATION_ERROR', message, [{ path, message }]);
}

// ── Estimated assets ────────────────────────────────────────────────────────

function toAssetDto(a: repo.AssetWithValue, baseValue: string | null): AssetDto {
  return {
    id: a.id,
    name: a.name,
    category: a.category,
    currency: a.currency as CurrencyCode,
    value: a.value,
    valuedOn: a.valuedOn,
    baseValue,
    includeInNetWorth: a.includeInNetWorth,
    notes: a.notes,
    archivedAt: a.archivedAt?.toISOString() ?? null,
    version: a.version,
  };
}

async function context(tx: AppTransaction, auth: AuthContext) {
  const me = await loadMe(tx, auth);
  const timezone = me.profile.timezone;
  return { base: me.profile.baseCurrency as CurrencyCode, today: todayIn(timezone), timezone };
}

/** Today's value in the base currency, or null when no rate is available. */
async function baseValueOf(
  rates: RateService,
  base: string,
  today: string,
  currency: string,
  value: string,
) {
  if (currency === base) return value;
  const quote = await rates.quote(currency as CurrencyCode, base as CurrencyCode, today);
  return quote ? convertAmount(value, quote.rate) : null;
}

/** An asset that's already an account would be counted twice. */
async function guardDoubleCount(tx: AppTransaction, userId: string, name: string) {
  const account = await repo.accountNamed(tx, userId, name);
  if (account) {
    const message = `“${account}” is already an account and counts toward your net worth. Don’t add it twice.`;
    throw new AppError('CONFLICT', message, [{ path: 'name', message }]);
  }
}

/** An estimate is what something is worth now or was worth then, never later. */
function guardValuationDate(valuedOn: string, today: string) {
  if (valuedOn > today) fieldError('valuedOn', 'Use today or an earlier date.');
}

async function requireAsset(tx: AppTransaction, userId: string, id: string) {
  const asset = await repo.findAsset(tx, userId, id);
  if (!asset) throw new AppError('NOT_FOUND', 'Asset not found.');
  return asset;
}

export async function listAssets(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  includeArchived: boolean,
): Promise<AssetDto[]> {
  const { assets, base, today } = await withUser(db, auth, async (tx) => ({
    assets: await repo.listAssets(tx, auth.userId, includeArchived),
    ...(await context(tx, auth)),
  }));
  return Promise.all(
    assets.map(async (a) =>
      toAssetDto(a, await baseValueOf(rates, base, today, a.currency, a.value)),
    ),
  );
}

export async function getAsset(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  id: string,
): Promise<AssetDetail> {
  const { asset, valuations, base, today } = await withUser(db, auth, async (tx) => ({
    asset: await requireAsset(tx, auth.userId, id),
    valuations: await repo.valuationsFor(tx, auth.userId, [id]),
    ...(await context(tx, auth)),
  }));
  return {
    ...toAssetDto(asset, await baseValueOf(rates, base, today, asset.currency, asset.value)),
    valuations: valuations.map((v) => ({
      id: v.id,
      value: v.value,
      valuedOn: v.valuedOn,
      note: v.note,
    })),
  };
}

export async function createAsset(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  input: CreateAssetInput,
): Promise<AssetDetail> {
  const id = await withUser(db, auth, async (tx) => {
    const { base, today } = await context(tx, auth);
    guardValuationDate(input.valuedOn, today);
    await guardDoubleCount(tx, auth.userId, input.name);
    const asset = await withUniqueGuard(
      () =>
        repo.insertAsset(tx, {
          userId: auth.userId,
          name: input.name,
          category: input.category,
          currency: input.currency ?? base,
          includeInNetWorth: input.includeInNetWorth,
          notes: input.notes ?? null,
        }),
      'name',
      DUPLICATE_NAME,
    );
    await repo.upsertValuation(tx, {
      userId: auth.userId,
      assetId: asset.id,
      value: input.value,
      valuedOn: input.valuedOn,
      note: null,
    });
    return asset.id;
  });
  return getAsset(db, rates, auth, id);
}

export async function updateAsset(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  id: string,
  input: UpdateAssetInput,
): Promise<AssetDetail> {
  const { version, ...fields } = input;
  await withUser(db, auth, async (tx) => {
    await requireAsset(tx, auth.userId, id);
    if (fields.name) await guardDoubleCount(tx, auth.userId, fields.name);
    const updated = await withUniqueGuard(
      () =>
        repo.updateAsset(tx, auth.userId, id, version, {
          ...(fields.name !== undefined && { name: fields.name }),
          ...(fields.category !== undefined && { category: fields.category }),
          ...(fields.includeInNetWorth !== undefined && {
            includeInNetWorth: fields.includeInNetWorth,
          }),
          ...(fields.notes !== undefined && { notes: fields.notes }),
        }),
      'name',
      DUPLICATE_NAME,
    );
    if (!updated)
      throw new AppError(
        'CONFLICT',
        'This asset changed since you opened it. Reload and try again.',
      );
  });
  return getAsset(db, rates, auth, id);
}

export async function addValuation(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  id: string,
  input: ValuationInput,
): Promise<AssetDetail> {
  await withUser(db, auth, async (tx) => {
    const asset = await requireAsset(tx, auth.userId, id);
    if (asset.archivedAt)
      fieldError('value', 'This asset is archived. Restore it to update its value.');
    guardValuationDate(input.valuedOn, (await context(tx, auth)).today);
    await repo.upsertValuation(tx, {
      userId: auth.userId,
      assetId: id,
      value: input.value,
      valuedOn: input.valuedOn,
      note: input.note || null,
    });
  });
  return getAsset(db, rates, auth, id);
}

/** Removes one estimate; the last one stays (an asset always has a value). */
export async function deleteValuation(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  valuationId: string,
): Promise<AssetDetail> {
  const assetId = await withUser(db, auth, async (tx) => {
    const valuation = await repo.findValuation(tx, auth.userId, valuationId);
    if (!valuation) throw new AppError('NOT_FOUND', 'Valuation not found.');
    const all = await repo.valuationsFor(tx, auth.userId, [valuation.assetId]);
    if (all.length <= 1) {
      throw new AppError(
        'CONFLICT',
        'An asset needs at least one value. Update it instead, or delete the asset.',
      );
    }
    await repo.deleteValuation(tx, auth.userId, valuationId);
    return valuation.assetId;
  });
  return getAsset(db, rates, auth, assetId);
}

export async function setAssetArchived(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  id: string,
  version: number,
  archived: boolean,
): Promise<AssetDetail> {
  await withUser(db, auth, async (tx) => {
    const asset = await requireAsset(tx, auth.userId, id);
    if (Boolean(asset.archivedAt) === archived) return;
    if (!archived) await guardDoubleCount(tx, auth.userId, asset.name);
    const updated = await withUniqueGuard(
      () =>
        repo.updateAsset(tx, auth.userId, id, version, {
          archivedAt: archived ? new Date() : null,
        }),
      'name',
      DUPLICATE_NAME,
    );
    if (!updated)
      throw new AppError(
        'CONFLICT',
        'This asset changed since you opened it. Reload and try again.',
      );
  });
  return getAsset(db, rates, auth, id);
}

export async function deleteAsset(db: AppDatabase, auth: AuthContext, id: string) {
  await withUser(db, auth, async (tx) => {
    if (!(await repo.deleteAsset(tx, auth.userId, id)))
      throw new AppError('NOT_FOUND', 'Asset not found.');
  });
}

// ── Net worth ───────────────────────────────────────────────────────────────

/** Archived items still count on dates before the day they were archived. */
type Dated<T> = T & { until: string | null };

export interface NetWorthInputs {
  base: CurrencyCode;
  today: string;
  /** Counted accounts, archived ones included (see `until`). */
  accounts: Dated<AccountDto>[];
  changes: DailyChange[];
  /** Counted estimated assets, archived ones included (see `until`). */
  assets: Dated<repo.AssetWithValue>[];
  valuations: repo.ValuationRow[];
  /** The first day anything was recorded, or null if nothing has been. */
  since: string | null;
}

/**
 * What net worth is built from: accounts and estimated assets that count
 * toward totals, the ledger's daily changes, and every estimate. Archived
 * ones (a closed account, a sold car) count up to the day they were archived,
 * so archiving never rewrites past months.
 *
 * Account balances everywhere else include entries dated after today, so
 * those count from today here too: today's net worth then matches the
 * accounts page exactly, and past month ends stay exact.
 */
export async function loadInputs(tx: AppTransaction, auth: AuthContext): Promise<NetWorthInputs> {
  const { base, today, timezone } = await context(tx, auth);
  const clamp = (date: string) => (date > today ? today : date);
  const until = (archivedAt: Date | string | null) =>
    archivedAt ? todayIn(timezone, new Date(archivedAt)) : null;
  const accounts = (await accountsRepo.listAccounts(tx, auth.userId, { includeArchived: true }))
    .map(toAccountDto)
    .filter((a) => a.includeInNetWorth)
    .map((a) => ({ ...a, openingDate: clamp(a.openingDate), until: until(a.archivedAt) }));
  const counted = new Set(accounts.map((a) => a.id));
  const changes = (await repo.dailyChanges(tx, auth.userId))
    .filter((c) => counted.has(c.accountId))
    .map((c) => ({ ...c, date: clamp(c.date) }));
  const assets = (await repo.listAssets(tx, auth.userId, true))
    .filter((a) => a.includeInNetWorth)
    .map((a) => ({ ...a, until: until(a.archivedAt) }));
  const valuations = await repo.valuationsFor(
    tx,
    auth.userId,
    assets.map((a) => a.id),
  );
  const firsts = [
    ...accounts.map((a) => a.openingDate),
    ...changes.map((c) => c.date),
    ...valuations.map((v) => v.valuedOn),
  ];
  const since = firsts.length > 0 ? firsts.reduce((a, b) => (a < b ? a : b)) : null;
  return { base, today, accounts, changes, assets, valuations, since };
}

function foreignCurrencies(inputs: NetWorthInputs) {
  return new Set(
    [...inputs.accounts.map((a) => a.currency), ...inputs.assets.map((a) => a.currency)].filter(
      (c) => c !== inputs.base,
    ),
  );
}

/**
 * Net worth on each date, converting with each date's ECB rates. May call
 * Frankfurter, so it runs outside any database transaction.
 */
export async function seriesFor(
  rates: RateService,
  inputs: NetWorthInputs,
  dates: string[],
): Promise<NetWorthPoint[]> {
  const dayRates = new Map<string, Record<string, string> | null>();
  if (foreignCurrencies(inputs).size > 0) {
    await Promise.all(
      dates.map(async (date) => dayRates.set(date, (await rates.ratesFor(date))?.rates ?? null)),
    );
  }
  const accounts: SeriesAccount[] = inputs.accounts.map((a) => ({
    id: a.id,
    class: a.class,
    currency: a.currency,
    openingBalance: a.openingBalance,
    openingDate: a.openingDate,
    until: a.until,
  }));
  const assets: SeriesAsset[] = inputs.assets.map((a) => ({
    id: a.id,
    currency: a.currency,
    valuations: inputs.valuations
      .filter((v) => v.assetId === a.id)
      .map((v) => ({ valuedOn: v.valuedOn, value: v.value })),
    until: a.until,
  }));
  return netWorthSeries({
    dates,
    accounts,
    changes: inputs.changes,
    assets,
    rateFor: (currency, date) => {
      if (currency === inputs.base) return '1';
      const r = dayRates.get(date);
      return r ? crossRate(r, currency, inputs.base) : null;
    },
  });
}

/** The last 12 month ends, oldest first, then today. */
export function historyDates(today: string): string[] {
  const dates: string[] = [];
  for (let back = 12; back >= 1; back -= 1) {
    dates.push(endOfMonth(addMonths(startOfMonth(today), -back)));
  }
  dates.push(today);
  return dates;
}

/** Today minus an earlier point; null if nothing was recorded yet back then. */
function changeSince(now: NetWorthPoint, then: NetWorthPoint | undefined, since: string | null) {
  if (!then || !since || then.date < since) return null;
  return { amount: toScale(dec(now.net).minus(then.net)), from: then.date };
}

/** Today's totals, the change since last month's end and a year's trend, for the Overview. */
export async function netWorthSnapshot(
  rates: RateService,
  inputs: NetWorthInputs,
): Promise<NetWorthSnapshot> {
  // The last 12 month ends and today; the 12th is last month's end.
  const points = await seriesFor(rates, inputs, historyDates(inputs.today));
  const then = points.at(-2);
  const now = points.at(-1);
  const { estimated, rateDate } = await estimatesToday(rates, inputs);
  return {
    currency: inputs.base,
    assets: now!.assets,
    liabilities: now!.liabilities,
    net: now!.net,
    inAccounts: toScale(dec(now!.assets).minus(estimated.total)),
    estimated: estimated.total,
    estimateCount: estimated.items.length,
    unconvertedCount: now!.missingRates,
    rateDate,
    change: changeSince(now!, then, inputs.since),
    // Month ends before anything was recorded would only draw a flat line at zero.
    trend: points
      .filter(
        (p, i) => i === points.length - 1 || (inputs.since !== null && p.date >= inputs.since),
      )
      .map((p) => ({ date: p.date, net: p.net })),
  };
}

async function todayConverter(rates: RateService, inputs: NetWorthInputs) {
  const todayRates = foreignCurrencies(inputs).size > 0 ? await rates.ratesFor(inputs.today) : null;
  const toBase = (currency: string, amount: string) => {
    if (currency === inputs.base) return toScale(amount);
    const rate = todayRates ? crossRate(todayRates.rates, currency, inputs.base) : null;
    return rate ? convertAmount(amount, rate) : null;
  };
  return { toBase, rateDate: todayRates?.effectiveDate ?? null };
}

const total = (items: NetWorthItem[]) =>
  toScale(items.reduce((s, i) => (i.baseValue === null ? s : s.plus(i.baseValue)), dec('0')));

async function estimatesToday(rates: RateService, inputs: NetWorthInputs) {
  const { toBase, rateDate } = await todayConverter(rates, inputs);
  const items: NetWorthItem[] = inputs.assets
    .filter((a) => !a.archivedAt)
    .map((a) => ({
      id: a.id,
      name: a.name,
      source: 'estimate',
      kind: a.category,
      currency: a.currency as CurrencyCode,
      value: a.value,
      baseValue: toBase(a.currency, a.value),
      valuedOn: a.valuedOn,
    }));
  return { estimated: { items, total: total(items) }, rateDate, toBase };
}

const GROUPS: { key: NetWorthGroup['key']; label: string; kinds: AccountKind[] }[] = [
  { key: 'cash', label: 'Cash & bank', kinds: ['cash', 'bank', 'e_wallet'] },
  { key: 'savings', label: 'Savings', kinds: ['savings'] },
  { key: 'investments', label: 'Investments', kinds: ['investment'] },
  { key: 'other_accounts', label: 'Other accounts', kinds: ['other_asset'] },
];

export async function getNetWorth(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
): Promise<NetWorthDto> {
  const inputs = await withUser(db, auth, (tx) => loadInputs(tx, auth));
  const { base, today, since } = inputs;
  const points = await seriesFor(rates, inputs, historyDates(today));
  const now = points.at(-1)!;
  const { estimated, rateDate, toBase } = await estimatesToday(rates, inputs);

  // Today's breakdown: the same balances the accounts page shows.
  const active = inputs.accounts.filter((a) => !a.archivedAt);
  const accountItem = (a: AccountDto): NetWorthItem => ({
    id: a.id,
    name: a.name,
    source: 'account',
    kind: a.kind,
    currency: a.currency,
    value: a.balance,
    baseValue: toBase(a.currency, a.balance),
    valuedOn: null,
  });
  const groups: NetWorthGroup[] = [];
  for (const g of GROUPS) {
    const items = active.filter((a) => g.kinds.includes(a.kind)).map(accountItem);
    if (items.length > 0) groups.push({ key: g.key, label: g.label, total: total(items), items });
  }
  if (estimated.items.length > 0) {
    groups.push({
      key: 'estimates',
      label: 'Estimated assets',
      total: estimated.total,
      items: estimated.items,
    });
  }
  const owed = active.filter((a) => a.class === 'liability').map(accountItem);
  if (owed.length > 0) groups.push({ key: 'owed', label: 'Owed', total: total(owed), items: owed });

  // History from the first month end that has anything in it (plus today).
  const firstMonthEnd = since ? endOfMonth(since) : today;
  const history = points.filter((p, i) => i === points.length - 1 || p.date >= firstMonthEnd);
  return {
    currency: base,
    today,
    since,
    assets: now.assets,
    liabilities: now.liabilities,
    net: now.net,
    inAccounts: toScale(dec(now.assets).minus(estimated.total)),
    estimated: estimated.total,
    rateDate,
    unconvertedCount: now.missingRates,
    groups,
    history,
    change: {
      month: changeSince(now, points.at(-2), since),
      year: changeSince(now, points[0], since),
    },
  };
}
