import { z } from 'zod';
import type {
  CreateTransactionInput,
  CurrencyCode,
  ListTransactionsQuery,
  TransactionDto,
  TransactionList,
  UpdateTransactionInput,
} from '@monvora/shared';
import { convertAmount, dec, toScale } from '@monvora/finance';
import type { AuthContext } from '../../auth/types.js';
import type { AppDatabase, AppTransaction } from '../../db/client.js';
import { withUser } from '../../db/rls.js';
import { AppError } from '../../http/errors.js';
import { findAccount } from '../accounts/accounts.repository.js';
import { findCategory } from '../categories/categories.repository.js';
import type { RateService } from '../exchange-rates/rates.service.js';
import { loadMe } from '../me/me.service.js';
import * as repo from './transactions.repository.js';

function fieldError(path: string, message: string): never {
  throw new AppError('VALIDATION_ERROR', message, [{ path, message }]);
}

export function toTransactionDto(row: repo.JoinedTransaction): TransactionDto {
  const t = row.t;
  return {
    id: t.id,
    type: t.type,
    occurredOn: t.occurredOn,
    description: t.description,
    notes: t.notes,
    amount: t.amount,
    currency: t.currency as CurrencyCode,
    account: {
      id: t.accountId,
      name: row.accountName,
      kind: row.accountKind,
      currency: t.currency as CurrencyCode,
    },
    counterAccount:
      t.counterAccountId && row.counterName && row.counterKind && t.counterCurrency
        ? {
            id: t.counterAccountId,
            name: row.counterName,
            kind: row.counterKind,
            currency: t.counterCurrency as CurrencyCode,
          }
        : null,
    counterAmount: t.counterAmount,
    counterCurrency: (t.counterCurrency as CurrencyCode | null) ?? null,
    category:
      t.categoryId && row.categoryName
        ? {
            id: t.categoryId,
            name: row.categoryName,
            parentName: row.parentName,
            archived: Boolean(row.categoryArchivedAt),
          }
        : null,
    baseCurrency: t.baseCurrency as CurrencyCode,
    baseAmount: t.baseAmount,
    fxRate: t.fxRate,
    fxRateDate: t.fxRateDate,
    fxSource: t.fxSource === 'identity' || t.fxSource === 'ecb' ? t.fxSource : null,
    version: t.version,
    createdAt: t.createdAt.toISOString(),
  };
}

const cursorSchema = z.object({
  v: z.string().max(40),
  c: z.string().max(60).optional(),
  i: z.uuid(),
});

function encodeCursor(row: repo.JoinedTransaction, sort: ListTransactionsQuery['sort']): string {
  const cursor: repo.Cursor = sort.startsWith('date')
    ? { v: row.t.occurredOn, c: row.createdAtExact, i: row.t.id }
    : { v: row.t.amount, i: row.t.id };
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

function decodeCursor(text: string | undefined): repo.Cursor | undefined {
  if (!text) return undefined;
  try {
    return cursorSchema.parse(JSON.parse(Buffer.from(text, 'base64url').toString('utf8')));
  } catch {
    throw new AppError(
      'VALIDATION_ERROR',
      'That page link is no longer valid. Start from the first page.',
    );
  }
}

export async function listTransactions(
  db: AppDatabase,
  auth: AuthContext,
  query: ListTransactionsQuery,
): Promise<TransactionList> {
  return withUser(db, auth, async (tx) => {
    const me = await loadMe(tx, auth);
    const rows = await repo.listTransactions(tx, auth.userId, query, decodeCursor(query.cursor));
    const page = rows.slice(0, query.limit);
    const hasMore = rows.length > query.limit;
    const sums = await repo.totals(tx, auth.userId, query);
    const dates = [...new Set(page.map((r) => r.t.occurredOn))];
    const nets = await repo.dayNets(tx, auth.userId, query, dates);
    return {
      transactions: page.map(toTransactionDto),
      nextCursor:
        hasMore && page.length > 0 ? encodeCursor(page[page.length - 1]!, query.sort) : null,
      totals: {
        currency: me.profile.baseCurrency,
        income: sums.income,
        expenses: sums.expenses,
        net: toScale(dec(sums.income).minus(sums.expenses)),
        count: Number(sums.count),
        transferCount: Number(sums.transferCount),
        unconvertedCount: Number(sums.unconvertedCount),
      },
      dayNets: Object.fromEntries(nets.map((n) => [n.date, n.net])),
    };
  });
}

async function requireTransaction(tx: AppTransaction, userId: string, id: string) {
  const row = await repo.findTransaction(tx, userId, id);
  if (!row) throw new AppError('NOT_FOUND', 'Transaction not found.');
  return row;
}

export async function getTransaction(db: AppDatabase, auth: AuthContext, id: string) {
  return withUser(db, auth, async (tx) =>
    toTransactionDto(await requireTransaction(tx, auth.userId, id)),
  );
}

/** A conversion picked for the account's currency, or null when no rate was available. */
export type Fx = { currency: string; rate: string; rateDate: string } | null;

type Conversion = Pick<repo.NewTransaction, 'baseAmount' | 'fxRate' | 'fxSource' | 'fxRateDate'>;

/**
 * Same currency: an identity conversion, recorded explicitly. Otherwise the
 * ECB rate for the transaction date, or no conversion (flagged, filled later).
 */
export function conversionFor(
  amount: string,
  currency: string,
  base: string,
  occurredOn: string,
  fx: Fx,
): Conversion {
  if (currency === base) {
    return { baseAmount: amount, fxRate: '1', fxSource: 'identity', fxRateDate: occurredOn };
  }
  if (fx && fx.currency === currency) {
    return {
      baseAmount: convertAmount(amount, fx.rate),
      fxRate: fx.rate,
      fxSource: 'ecb',
      fxRateDate: fx.rateDate,
    };
  }
  return { baseAmount: null, fxRate: null, fxSource: null, fxRateDate: null };
}

/**
 * Checks every reference and builds the row. Archived accounts and categories
 * can't take new transactions, but an edit that keeps an archived reference
 * unchanged is allowed (fixing an old typo shouldn't be blocked).
 *
 * `fx` is resolved before this runs, outside the database transaction, since
 * it may call the rate service. Base-currency accounts never need one.
 */
async function buildRow(
  tx: AppTransaction,
  auth: AuthContext,
  input: CreateTransactionInput,
  fx: Fx,
  existing?: repo.TransactionRow,
): Promise<repo.NewTransaction> {
  const me = await loadMe(tx, auth);
  const base = me.profile.baseCurrency;

  const account = await findAccount(tx, auth.userId, input.accountId);
  if (!account) fieldError('accountId', 'Choose one of your accounts.');
  if (account.archivedAt && account.id !== existing?.accountId) {
    fieldError('accountId', 'This account is archived. Restore it to add transactions.');
  }

  const conversion = conversionFor(input.amount, account.currency, base, input.occurredOn, fx);

  const values: repo.NewTransaction = {
    userId: auth.userId,
    type: input.type,
    accountId: account.id,
    amount: input.amount,
    currency: account.currency,
    occurredOn: input.occurredOn,
    description: input.description ?? '',
    notes: input.notes || null,
    baseCurrency: base,
    ...conversion,
    categoryId: null,
    counterAccountId: null,
    counterAmount: null,
    counterCurrency: null,
  };

  if (input.type === 'transfer') {
    const counter = await findAccount(tx, auth.userId, input.counterAccountId);
    if (!counter) fieldError('counterAccountId', 'Choose one of your accounts.');
    if (counter.archivedAt && counter.id !== existing?.counterAccountId) {
      fieldError('counterAccountId', 'This account is archived. Restore it to transfer to it.');
    }
    // Within one currency the same amount arrives. Across currencies the person
    // says what arrived: banks and wallets apply their own rates and fees.
    const sameCurrency = counter.currency === account.currency;
    if (!sameCurrency && !input.counterAmount) {
      fieldError('counterAmount', `Enter the amount received in ${counter.currency}.`);
    }
    return {
      ...values,
      counterAccountId: counter.id,
      counterAmount: sameCurrency ? input.amount : input.counterAmount!,
      counterCurrency: counter.currency,
    };
  }

  const category = await findCategory(tx, auth.userId, input.categoryId);
  if (!category) fieldError('categoryId', 'Choose one of your categories.');
  if (category.kind !== input.type) {
    fieldError(
      'categoryId',
      input.type === 'income' ? 'Choose an income category.' : 'Choose an expense category.',
    );
  }
  if (category.archivedAt && category.id !== existing?.categoryId) {
    fieldError('categoryId', 'This category is archived. Restore it or choose another.');
  }
  return { ...values, categoryId: category.id };
}

/**
 * Validates and inserts a transaction inside an existing database transaction
 * (used by recurring rules, which record the occurrence in the same unit).
 */
export async function insertTransactionWith(
  tx: AppTransaction,
  auth: AuthContext,
  input: CreateTransactionInput,
  fx: Fx,
): Promise<string> {
  return repo.insertTransaction(tx, await buildRow(tx, auth, input, fx));
}

/** The account's currency and the user's base currency, read under RLS. */
async function currenciesFor(db: AppDatabase, auth: AuthContext, accountId: string) {
  return withUser(db, auth, async (tx) => {
    const me = await loadMe(tx, auth);
    const account = await findAccount(tx, auth.userId, accountId);
    return { base: me.profile.baseCurrency, account: account?.currency ?? null };
  });
}

export async function resolveFx(
  rates: RateService,
  from: string | null,
  base: string,
  day: string,
): Promise<Fx> {
  if (!from || from === base) return null;
  const quote = await rates.quote(from as CurrencyCode, base as CurrencyCode, day);
  return quote ? { currency: from, rate: quote.rate, rateDate: quote.effectiveDate } : null;
}

export async function createTransaction(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  input: CreateTransactionInput,
): Promise<TransactionDto> {
  const { base, account } = await currenciesFor(db, auth, input.accountId);
  const fx = await resolveFx(rates, account, base, input.occurredOn);
  return withUser(db, auth, async (tx) => {
    const id = await repo.insertTransaction(tx, await buildRow(tx, auth, input, fx));
    return toTransactionDto(await requireTransaction(tx, auth.userId, id));
  });
}

export async function updateTransaction(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  id: string,
  input: UpdateTransactionInput,
): Promise<TransactionDto> {
  const { version, ...fields } = input;
  const before = await withUser(
    db,
    auth,
    async (tx) => (await requireTransaction(tx, auth.userId, id)).t,
  );
  const { base, account } = await currenciesFor(db, auth, fields.accountId);

  // The rate recorded with a transaction is kept: editing the amount or the
  // description reuses it. Only a new date or another currency needs a new rate.
  const keepsRate =
    before.fxSource === 'ecb' &&
    before.fxRate !== null &&
    before.fxRateDate !== null &&
    before.currency === account &&
    before.occurredOn === fields.occurredOn;
  const fx: Fx = keepsRate
    ? { currency: before.currency, rate: before.fxRate!, rateDate: before.fxRateDate! }
    : await resolveFx(rates, account, base, fields.occurredOn);

  return withUser(db, auth, async (tx) => {
    const existing = await requireTransaction(tx, auth.userId, id);
    const { userId: _userId, ...values } = await buildRow(
      tx,
      auth,
      fields as CreateTransactionInput,
      fx,
      existing.t,
    );
    const updated = await repo.updateTransaction(tx, auth.userId, id, version, values);
    if (!updated) {
      throw new AppError(
        'CONFLICT',
        'This transaction changed since you opened it. Reload and try again.',
      );
    }
    return toTransactionDto(await requireTransaction(tx, auth.userId, id));
  });
}

/**
 * Fills in conversions that were missing because no rate was available when
 * the transaction was saved, using the rate for each transaction's own date.
 * Transactions that already have a rate are never touched.
 */
export async function convertMissing(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
): Promise<{ converted: number; remaining: number }> {
  const pending = await withUser(db, auth, (tx) => repo.unconverted(tx, auth.userId));
  let converted = 0;
  for (const row of pending) {
    const fx = await resolveFx(rates, row.currency, row.baseCurrency, row.occurredOn);
    if (!fx) continue;
    const done = await withUser(db, auth, (tx) =>
      repo.fillConversion(tx, auth.userId, row.id, {
        baseAmount: convertAmount(row.amount, fx.rate),
        fxRate: fx.rate,
        fxSource: 'ecb',
        fxRateDate: fx.rateDate,
      }),
    );
    if (done) converted += 1;
  }
  return { converted, remaining: pending.length - converted };
}

export async function deleteTransaction(
  db: AppDatabase,
  auth: AuthContext,
  id: string,
  version: number,
) {
  await withUser(db, auth, async (tx) => {
    await requireTransaction(tx, auth.userId, id);
    const deleted = await repo.deleteTransaction(tx, auth.userId, id, version);
    if (!deleted) {
      throw new AppError(
        'CONFLICT',
        'This transaction changed since you opened it. Reload and try again.',
      );
    }
  });
}
