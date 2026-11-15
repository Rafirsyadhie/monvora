import {
  accountClassOf,
  todayIn,
  type AccountDto,
  type AccountsSummary,
  type CreateAccountInput,
  type CurrencyCode,
  type UpdateAccountInput,
} from '@monvora/shared';
import { sum, toScale } from '@monvora/finance';
import type { AuthContext } from '../../auth/types.js';
import type { AppDatabase, AppTransaction } from '../../db/client.js';
import { withUser } from '../../db/rls.js';
import { withUniqueGuard } from '../../http/db-errors.js';
import { AppError } from '../../http/errors.js';
import { loadMe } from '../me/me.service.js';
import * as repo from './accounts.repository.js';

const DUPLICATE_NAME = 'You already have an account with this name.';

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
    institution: row.institution,
    includeInNetWorth: row.includeInNetWorth,
    sortOrder: row.sortOrder,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    transactionCount: row.transactionCount,
    version: row.version,
  };
}

/** Totals over active accounts that count toward net worth. */
export function summarize(accounts: AccountDto[], currency: CurrencyCode): AccountsSummary {
  const counted = accounts.filter((a) => !a.archivedAt && a.includeInNetWorth);
  const assets = sum(counted.filter((a) => a.class === 'asset').map((a) => a.balance));
  const liabilities = sum(counted.filter((a) => a.class === 'liability').map((a) => a.balance));
  return {
    currency,
    assets: toScale(assets),
    liabilities: toScale(liabilities),
    net: toScale(assets.plus(liabilities)),
  };
}

async function requireAccount(tx: AppTransaction, userId: string, id: string) {
  const row = await repo.findAccount(tx, userId, id);
  if (!row) throw new AppError('NOT_FOUND', 'Account not found.');
  return row;
}

export async function listAccounts(
  db: AppDatabase,
  auth: AuthContext,
  options: { includeArchived: boolean },
): Promise<{ accounts: AccountDto[]; summary: AccountsSummary }> {
  return withUser(db, auth, async (tx) => {
    const me = await loadMe(tx, auth);
    const accounts = (await repo.listAccounts(tx, auth.userId, options)).map(toAccountDto);
    return { accounts, summary: summarize(accounts, me.profile.baseCurrency) };
  });
}

export async function getAccount(
  db: AppDatabase,
  auth: AuthContext,
  id: string,
): Promise<AccountDto> {
  return withUser(db, auth, async (tx) => toAccountDto(await requireAccount(tx, auth.userId, id)));
}

export async function createAccount(
  db: AppDatabase,
  auth: AuthContext,
  input: CreateAccountInput,
): Promise<AccountDto> {
  return withUser(db, auth, async (tx) => {
    const me = await loadMe(tx, auth);
    const base = me.profile.baseCurrency;
    if (input.currency && input.currency !== base) {
      const message = `Only your base currency (${base}) is supported for now. Multi-currency accounts arrive in a later update.`;
      throw new AppError('VALIDATION_ERROR', message, [{ path: 'currency', message }]);
    }
    const row = await withUniqueGuard(
      async () =>
        repo.insertAccount(tx, {
          userId: auth.userId,
          name: input.name,
          kind: input.kind,
          currency: base,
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
  const updated = await withUniqueGuard(
    () => repo.updateAccount(tx, userId, id, version, patch),
    'name',
    DUPLICATE_NAME,
  );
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
  auth: AuthContext,
  id: string,
  input: UpdateAccountInput,
): Promise<AccountDto> {
  const { version, ...fields } = input;
  return withUser(db, auth, (tx) =>
    applyUpdate(tx, auth.userId, id, version, {
      ...(fields.name !== undefined && { name: fields.name }),
      ...(fields.kind !== undefined && { kind: fields.kind }),
      ...(fields.openingBalance !== undefined && { openingBalance: fields.openingBalance }),
      ...(fields.openingDate !== undefined && { openingDate: fields.openingDate }),
      ...(fields.institution !== undefined && { institution: fields.institution }),
      ...(fields.includeInNetWorth !== undefined && {
        includeInNetWorth: fields.includeInNetWorth,
      }),
      ...(fields.sortOrder !== undefined && { sortOrder: fields.sortOrder }),
    }),
  );
}

export async function setArchived(
  db: AppDatabase,
  auth: AuthContext,
  id: string,
  version: number,
  archived: boolean,
): Promise<AccountDto> {
  return withUser(db, auth, async (tx) => {
    const current = await requireAccount(tx, auth.userId, id);
    if (Boolean(current.archivedAt) === archived) return toAccountDto(current);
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
    await repo.deleteAccount(tx, auth.userId, id);
  });
}
