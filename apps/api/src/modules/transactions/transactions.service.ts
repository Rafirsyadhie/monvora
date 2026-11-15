import { z } from 'zod';
import type {
  CreateTransactionInput,
  CurrencyCode,
  ListTransactionsQuery,
  TransactionDto,
  TransactionList,
  UpdateTransactionInput,
} from '@monvora/shared';
import { dec, toScale } from '@monvora/finance';
import type { AuthContext } from '../../auth/types.js';
import type { AppDatabase, AppTransaction } from '../../db/client.js';
import { withUser } from '../../db/rls.js';
import { AppError } from '../../http/errors.js';
import { findAccount } from '../accounts/accounts.repository.js';
import { findCategory } from '../categories/categories.repository.js';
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
    account: { id: t.accountId, name: row.accountName, kind: row.accountKind },
    counterAccount:
      t.counterAccountId && row.counterName && row.counterKind
        ? { id: t.counterAccountId, name: row.counterName, kind: row.counterKind }
        : null,
    counterAmount: t.counterAmount,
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

/**
 * Checks every reference and builds the row. Archived accounts and categories
 * can't take new transactions, but an edit that keeps an archived reference
 * unchanged is allowed (fixing an old typo shouldn't be blocked).
 */
async function buildRow(
  tx: AppTransaction,
  auth: AuthContext,
  input: CreateTransactionInput,
  existing?: repo.TransactionRow,
): Promise<repo.NewTransaction> {
  const me = await loadMe(tx, auth);
  const base = me.profile.baseCurrency;

  const account = await findAccount(tx, auth.userId, input.accountId);
  if (!account) fieldError('accountId', 'Choose one of your accounts.');
  if (account.archivedAt && account.id !== existing?.accountId) {
    fieldError('accountId', 'This account is archived. Restore it to add transactions.');
  }
  if (account.currency !== base) {
    fieldError('accountId', 'Only base-currency accounts are supported for now.');
  }

  const values: repo.NewTransaction = {
    userId: auth.userId,
    type: input.type,
    accountId: account.id,
    amount: input.amount,
    currency: account.currency,
    occurredOn: input.occurredOn,
    description: input.description ?? '',
    notes: input.notes || null,
    // Same currency as the base: an identity conversion, recorded explicitly.
    baseCurrency: base,
    baseAmount: input.amount,
    fxRate: '1',
    fxSource: 'identity',
    fxRateDate: input.occurredOn,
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
    if (counter.currency !== account.currency) {
      fieldError(
        'counterAccountId',
        'Transfers between currencies arrive with multi-currency support.',
      );
    }
    return {
      ...values,
      counterAccountId: counter.id,
      counterAmount: input.amount,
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

export async function createTransaction(
  db: AppDatabase,
  auth: AuthContext,
  input: CreateTransactionInput,
): Promise<TransactionDto> {
  return withUser(db, auth, async (tx) => {
    const id = await repo.insertTransaction(tx, await buildRow(tx, auth, input));
    return toTransactionDto(await requireTransaction(tx, auth.userId, id));
  });
}

export async function updateTransaction(
  db: AppDatabase,
  auth: AuthContext,
  id: string,
  input: UpdateTransactionInput,
): Promise<TransactionDto> {
  const { version, ...fields } = input;
  return withUser(db, auth, async (tx) => {
    const existing = await requireTransaction(tx, auth.userId, id);
    const { userId: _userId, ...values } = await buildRow(
      tx,
      auth,
      fields as CreateTransactionInput,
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
