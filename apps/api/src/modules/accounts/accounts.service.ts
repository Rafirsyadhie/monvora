import {
  accountClassOf,
  todayIn,
  type AccountDto,
  type AccountsSummary,
  type CreateAccountInput,
  type CurrencyCode,
  type UpdateAccountInput,
} from '@monvora/shared';
import { convertAmount, crossRate, sum, toScale } from '@monvora/finance';
import type { AuthContext } from '../../auth/types.js';
import type { AppDatabase, AppTransaction } from '../../db/client.js';
import { withUser } from '../../db/rls.js';
import { withUniqueGuard } from '../../http/db-errors.js';
import { AppError, pgErrorCode } from '../../http/errors.js';
import type { RateService } from '../exchange-rates/rates.service.js';
import { loadMe } from '../me/me.service.js';
import { assetNamed } from '../networth/networth.repository.js';
import * as repo from './accounts.repository.js';

const DUPLICATE_NAME = 'You already have an account with this name.';

/** An account as stored; `baseBalance` is filled in by `withBaseValues`. */
export function toAccountDto(row: repo.AccountWithBalance): AccountDto {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    class: accountClassOf(row.kind),
    currency: row.currency as CurrencyCode,
    openingBalance: row.openingBalance,
    openingDate: row.openingDate,
    balance: row.balance,
    baseBalance: null,
    rate: null,
    institution: row.institution,
    includeInNetWorth: row.includeInNetWorth,
    sortOrder: row.sortOrder,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    transactionCount: row.transactionCount,
    version: row.version,
  };
}

/**
 * Adds each balance in the base currency at the latest ECB rate for `day`.
 * A balance is a current value, so it uses today's rate (unlike a transaction,
 * which keeps the rate of its own date). Runs outside any database
 * transaction because the rate service may call Frankfurter.
 */
export async function withBaseValues(
  rates: RateService,
  base: CurrencyCode,
  day: string,
  accounts: AccountDto[],
): Promise<{ accounts: AccountDto[]; rateDate: string | null }> {
  const needsRates = accounts.some((a) => a.currency !== base);
  const dayRates = needsRates ? await rates.ratesFor(day) : null;
  return {
    rateDate: dayRates?.effectiveDate ?? null,
    accounts: accounts.map((a) => {
      if (a.currency === base) return { ...a, baseBalance: a.balance, rate: null };
      const rate = dayRates ? crossRate(dayRates.rates, a.currency, base) : null;
      return rate
        ? {
            ...a,
            baseBalance: convertAmount(a.balance, rate),
            rate: { rate, effectiveDate: dayRates!.effectiveDate },
          }
        : { ...a, baseBalance: null, rate: null };
    }),
  };
}

/**
 * Totals in the base currency over active accounts that count toward net
 * worth. Accounts without a rate are left out and counted, never guessed.
 */
export function summarize(
  accounts: AccountDto[],
  currency: CurrencyCode,
  rateDate: string | null,
): AccountsSummary {
  const counted = accounts.filter((a) => !a.archivedAt && a.includeInNetWorth);
  const converted = counted.filter((a) => a.baseBalance !== null);
  const assets = sum(converted.filter((a) => a.class === 'asset').map((a) => a.baseBalance!));
  const liabilities = sum(
    converted.filter((a) => a.class === 'liability').map((a) => a.baseBalance!),
  );
  return {
    currency,
    assets: toScale(assets),
    liabilities: toScale(liabilities),
    net: toScale(assets.plus(liabilities)),
    unconvertedCount: counted.length - converted.length,
    rateDate: counted.some((a) => a.currency !== currency) ? rateDate : null,
  };
}

/** An account named like an estimated asset would count the same thing twice in net worth. */
async function guardEstimateName(tx: AppTransaction, userId: string, name: string) {
  const asset = await assetNamed(tx, userId, name);
  if (asset) {
    const message = `“${asset}” is already an estimated asset in Net worth. Archive it there first, or use another name.`;
    throw new AppError('CONFLICT', message, [{ path: 'name', message }]);
  }
}

async function requireAccount(tx: AppTransaction, userId: string, id: string) {
  const row = await repo.findAccount(tx, userId, id);
  if (!row) throw new AppError('NOT_FOUND', 'Account not found.');
  return row;
}

/** Runs `work` under RLS, then adds base-currency values to the account it returns. */
async function presentOne(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  work: (tx: AppTransaction) => Promise<AccountDto>,
): Promise<AccountDto> {
  const { dto, base, day } = await withUser(db, auth, async (tx) => {
    const me = await loadMe(tx, auth);
    return {
      dto: await work(tx),
      base: me.profile.baseCurrency,
      day: todayIn(me.profile.timezone),
    };
  });
  return (await withBaseValues(rates, base, day, [dto])).accounts[0]!;
}

export async function listAccounts(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  options: { includeArchived: boolean },
): Promise<{ accounts: AccountDto[]; summary: AccountsSummary }> {
  const { raw, base, day } = await withUser(db, auth, async (tx) => {
    const me = await loadMe(tx, auth);
    return {
      raw: (await repo.listAccounts(tx, auth.userId, options)).map(toAccountDto),
      base: me.profile.baseCurrency,
      day: todayIn(me.profile.timezone),
    };
  });
  const { accounts, rateDate } = await withBaseValues(rates, base, day, raw);
  return { accounts, summary: summarize(accounts, base, rateDate) };
}

export async function getAccount(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  id: string,
): Promise<AccountDto> {
  return presentOne(db, rates, auth, async (tx) =>
    toAccountDto(await requireAccount(tx, auth.userId, id)),
  );
}

export async function createAccount(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  input: CreateAccountInput,
): Promise<AccountDto> {
  return presentOne(db, rates, auth, async (tx) => {
    const me = await loadMe(tx, auth);
    await guardEstimateName(tx, auth.userId, input.name);
    const row = await withUniqueGuard(
      async () =>
        repo.insertAccount(tx, {
          userId: auth.userId,
          name: input.name,
          kind: input.kind,
          currency: input.currency ?? me.profile.baseCurrency,
          openingBalance: input.openingBalance,
          openingDate: input.openingDate ?? todayIn(me.profile.timezone),
          institution: input.institution ?? null,
          includeInNetWorth: input.includeInNetWorth ?? true,
          sortOrder: (await repo.maxSortOrder(tx, auth.userId)) + 1,
        }),
      'name',
      DUPLICATE_NAME,
    );
    return toAccountDto(await requireAccount(tx, auth.userId, row.id));
  });
}

async function applyUpdate(
  tx: AppTransaction,
  userId: string,
  id: string,
  version: number,
  patch: Partial<repo.NewAccount>,
): Promise<AccountDto> {
  let updated;
  try {
    updated = await withUniqueGuard(
      () => repo.updateAccount(tx, userId, id, version, patch),
      'name',
      DUPLICATE_NAME,
    );
  } catch (error) {
    // Debt details reference the account's kind (they only fit cards and loans).
    if (pgErrorCode(error) === '23503' && patch.kind) {
      const message =
        'This account has debt details. Remove them in Debts before changing it to this type.';
      throw new AppError('CONFLICT', message, [{ path: 'kind', message }]);
    }
    throw error;
  }
  if (!updated) {
    await requireAccount(tx, userId, id); // 404 if it doesn't exist (or isn't yours)
    throw new AppError(
      'CONFLICT',
      'This account changed since you opened it. Reload and try again.',
    );
  }
  return toAccountDto(await requireAccount(tx, userId, id));
}

export async function updateAccount(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  id: string,
  input: UpdateAccountInput,
): Promise<AccountDto> {
  const { version, ...fields } = input;
  return presentOne(db, rates, auth, async (tx) => {
    if (fields.name !== undefined) await guardEstimateName(tx, auth.userId, fields.name);
    return applyUpdate(tx, auth.userId, id, version, {
      ...(fields.name !== undefined && { name: fields.name }),
      ...(fields.kind !== undefined && { kind: fields.kind }),
      ...(fields.openingBalance !== undefined && { openingBalance: fields.openingBalance }),
      ...(fields.openingDate !== undefined && { openingDate: fields.openingDate }),
      ...(fields.institution !== undefined && { institution: fields.institution }),
      ...(fields.includeInNetWorth !== undefined && {
        includeInNetWorth: fields.includeInNetWorth,
      }),
      ...(fields.sortOrder !== undefined && { sortOrder: fields.sortOrder }),
    });
  });
}

export async function setArchived(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  id: string,
  version: number,
  archived: boolean,
): Promise<AccountDto> {
  return presentOne(db, rates, auth, async (tx) => {
    const current = await requireAccount(tx, auth.userId, id);
    if (Boolean(current.archivedAt) === archived) return toAccountDto(current);
    if (!archived) await guardEstimateName(tx, auth.userId, current.name);
    return applyUpdate(tx, auth.userId, id, version, { archivedAt: archived ? new Date() : null });
  });
}

export async function deleteAccount(db: AppDatabase, auth: AuthContext, id: string): Promise<void> {
  await withUser(db, auth, async (tx) => {
    const current = await requireAccount(tx, auth.userId, id);
    if (current.transactionCount > 0) {
      throw new AppError(
        'CONFLICT',
        'This account has transactions, so it can’t be deleted. Archive it instead to keep its history.',
      );
    }
    try {
      await repo.deleteAccount(tx, auth.userId, id);
    } catch (error) {
      if (pgErrorCode(error) === '23503') {
        throw new AppError(
          'CONFLICT',
          'A recurring transaction uses this account. Change or delete that schedule first, or archive the account.',
        );
      }
      throw error;
    }
  });
}
