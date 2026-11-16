import {
  MAX_IMPORT_ROWS,
  normalizeImportRows,
  type CreateImportProfileInput,
  type CurrencyCode,
  type ImportBatchDto,
  type ImportCommit,
  type ImportPreview,
  type ImportPreviewLine,
  type ImportProfileDto,
  type ImportRequest,
  type ImportResult,
  type UpdateImportProfileInput,
} from '@monvora/shared';
import { toScale } from '@monvora/finance';
import type { AuthContext } from '../../auth/types.js';
import type { AppDatabase, AppTransaction } from '../../db/client.js';
import { withUser } from '../../db/rls.js';
import { withUniqueGuard } from '../../http/db-errors.js';
import { AppError } from '../../http/errors.js';
import { findAccount } from '../accounts/accounts.repository.js';
import { listCategories } from '../categories/categories.repository.js';
import type { RateService } from '../exchange-rates/rates.service.js';
import { loadMe } from '../me/me.service.js';
import { conversionFor, resolveFx, type Fx } from '../transactions/transactions.service.js';
import * as repo from './imports.repository.js';

const DUPLICATE_PROFILE = 'You already have a profile with this name.';

function fieldError(path: string, message: string): never {
  throw new AppError('VALIDATION_ERROR', message, [{ path, message }]);
}

const normal = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Validates a whole import against the database: the account and default
 * categories, each row (date, amount, currency, category) and duplicates,
 * both against the account's existing transactions and within the file.
 */
async function prepare(tx: AppTransaction, auth: AuthContext, req: ImportRequest) {
  const me = await loadMe(tx, auth);
  const account = await findAccount(tx, auth.userId, req.accountId);
  if (!account) fieldError('accountId', 'Choose one of your accounts.');
  if (account.archivedAt)
    fieldError('accountId', 'This account is archived. Restore it to import into it.');

  const categories = await listCategories(tx, auth.userId, false);
  const byId = new Map(categories.map((c) => [c.id, c]));
  const fallback = {
    expense: byId.get(req.defaultExpenseCategoryId),
    income: byId.get(req.defaultIncomeCategoryId),
  };
  if (fallback.expense?.kind !== 'expense') {
    fieldError('defaultExpenseCategoryId', 'Choose one of your expense categories.');
  }
  if (fallback.income?.kind !== 'income') {
    fieldError('defaultIncomeCategoryId', 'Choose one of your income categories.');
  }
  const byName = new Map(categories.map((c) => [`${c.kind}:${normal(c.name)}`, c]));

  const { mappingErrors, lines } = normalizeImportRows(req.rows, req.mapping);
  if (lines.length > MAX_IMPORT_ROWS) {
    fieldError(
      'rows',
      `This file has ${lines.length} rows. Import at most ${MAX_IMPORT_ROWS} at a time.`,
    );
  }
  const preview: ImportPreviewLine[] = [];
  if (mappingErrors.length === 0) {
    const dates = lines
      .map((l) => l.date)
      .filter((d): d is string => d !== null)
      .sort();
    const existing = dates.length
      ? await repo.existingOnAccount(tx, auth.userId, account.id, dates[0]!, dates.at(-1)!)
      : [];
    const existingByKey = new Map<string, (typeof existing)[number]>();
    for (const e of existing) {
      const key = `${e.date}|${e.type}|${toScale(e.amount)}`;
      if (!existingByKey.has(key)) existingByKey.set(key, e);
    }
    const seen = new Map<string, number>();

    for (const l of lines) {
      const errors = [...l.errors];
      if (l.currency && l.currency !== account.currency) {
        errors.push({
          field: 'currency',
          message: `This row is in ${l.currency}, but ${account.name} is in ${account.currency}.`,
        });
      }
      let category: ImportPreviewLine['category'] = null;
      if (l.type) {
        const match = l.category ? byName.get(`${l.type}:${normal(l.category)}`) : undefined;
        const chosen = match ?? fallback[l.type]!;
        category = { id: chosen.id, name: chosen.name, matched: Boolean(match) };
      }
      let duplicateOf: ImportPreviewLine['duplicateOf'] = null;
      let duplicateLine: number | null = null;
      if (l.date && l.type && l.amount) {
        const key = `${l.date}|${l.type}|${toScale(l.amount)}`;
        const hit = existingByKey.get(key);
        if (hit) duplicateOf = { id: hit.id, date: hit.date, description: hit.description };
        const fileKey = `${key}|${normal(l.description)}`;
        duplicateLine = seen.get(fileKey) ?? null;
        if (duplicateLine === null) seen.set(fileKey, l.line);
      }
      preview.push({
        line: l.line,
        date: l.date,
        type: l.type,
        amount: l.amount === null ? null : toScale(l.amount),
        description: l.description,
        notes: l.notes,
        category,
        status: errors.length ? 'error' : duplicateOf || duplicateLine ? 'duplicate' : 'ready',
        errors,
        duplicateOf,
        duplicateLine,
      });
    }
  }
  const count = (s: ImportPreviewLine['status']) => preview.filter((l) => l.status === s).length;
  return {
    base: me.profile.baseCurrency,
    account,
    preview: {
      account: { id: account.id, name: account.name, currency: account.currency as CurrencyCode },
      mappingErrors,
      lines: preview,
      summary: {
        rows: lines.length,
        ready: count('ready'),
        duplicates: count('duplicate'),
        errors: count('error'),
      },
    } satisfies ImportPreview,
  };
}

export async function previewImport(
  db: AppDatabase,
  auth: AuthContext,
  req: ImportRequest,
): Promise<ImportPreview> {
  return (await withUser(db, auth, (tx) => prepare(tx, auth, req))).preview;
}

/** Which included lines can't go in, in plain words (at most 20, for the error report). */
function refusals(lines: ImportPreviewLine[], req: ImportCommit) {
  const byLine = new Map(lines.map((l) => [l.line, l]));
  const confirmed = new Set(req.confirmDuplicates);
  const errors: { path: string; message: string }[] = [];
  let changed = false;
  for (const n of new Set(req.include)) {
    const l = byLine.get(n);
    if (!l) errors.push({ path: `line ${n}`, message: `Row ${n} isn’t in the file.` });
    else if (l.status === 'error') {
      errors.push({
        path: `line ${n}`,
        message: `Row ${n}: ${l.errors.map((e) => e.message).join(' ')}`,
      });
    } else if (l.status === 'duplicate' && !confirmed.has(n)) {
      changed = true;
      errors.push({
        path: `line ${n}`,
        message: `Row ${n} now matches a transaction already in this account.`,
      });
    }
  }
  return { errors: errors.slice(0, 20), total: errors.length, changed };
}

/**
 * Imports the chosen rows as one unit: everything is checked again, rates are
 * resolved first (outside the database transaction), then the import record
 * and every transaction are written in a single transaction. Any failure
 * leaves nothing behind.
 */
export async function commitImport(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  req: ImportCommit,
): Promise<ImportResult> {
  const first = await withUser(db, auth, (tx) => prepare(tx, auth, req));
  if (first.preview.mappingErrors.length) {
    throw new AppError('VALIDATION_ERROR', first.preview.mappingErrors[0]!, [
      { path: 'mapping', message: first.preview.mappingErrors[0]! },
    ]);
  }
  const check = (lines: ImportPreviewLine[]) => {
    const r = refusals(lines, req);
    if (r.total === 0) return;
    const message = r.changed
      ? 'Some rows now match transactions already in this account (were they just imported?). Check the preview again.'
      : `${r.total} of the chosen rows can’t be imported. Nothing was imported.`;
    throw new AppError(r.changed ? 'CONFLICT' : 'VALIDATION_ERROR', message, r.errors);
  };
  check(first.preview.lines);

  const chosen = new Set(req.include);
  const lines = first.preview.lines.filter((l) => chosen.has(l.line));
  const fxByDate = new Map<string, Fx>();
  if (first.account.currency !== first.base) {
    for (const date of new Set(lines.map((l) => l.date!))) {
      fxByDate.set(date, await resolveFx(rates, first.account.currency, first.base, date));
    }
  }

  return withUser(db, auth, async (tx) => {
    // Checked again inside the write, so nothing changed in between.
    const again = await prepare(tx, auth, req);
    check(again.preview.lines);
    const batch = await repo.insertBatch(tx, {
      userId: auth.userId,
      accountId: again.account.id,
      currency: again.account.currency,
      fileName: req.fileName,
      rowCount: again.preview.summary.rows,
      importedCount: lines.length,
    });
    await repo.insertTransactions(
      tx,
      again.preview.lines
        .filter((l) => chosen.has(l.line))
        .map((l) => ({
          userId: auth.userId,
          type: l.type!,
          accountId: again.account.id,
          amount: l.amount!,
          currency: again.account.currency,
          categoryId: l.category!.id,
          occurredOn: l.date!,
          description: l.description,
          notes: l.notes,
          baseCurrency: again.base,
          ...conversionFor(
            l.amount!,
            again.account.currency,
            again.base,
            l.date!,
            fxByDate.get(l.date!) ?? null,
          ),
          importBatchId: batch.id,
        })),
    );
    return {
      batchId: batch.id,
      imported: lines.length,
      skipped: again.preview.summary.rows - lines.length,
    };
  });
}

export async function listImports(db: AppDatabase, auth: AuthContext): Promise<ImportBatchDto[]> {
  const rows = await withUser(db, auth, (tx) => repo.listBatches(tx, auth.userId));
  return rows.map((b) => ({
    id: b.id,
    fileName: b.fileName,
    account: { id: b.accountId, name: b.accountName },
    rowCount: b.rowCount,
    importedCount: b.importedCount,
    remaining: Number(b.remaining),
    createdAt: b.createdAt.toISOString(),
  }));
}

/** Removes everything an import added (including transactions edited since). */
export async function undoImport(db: AppDatabase, auth: AuthContext, id: string) {
  return withUser(db, auth, async (tx) => {
    if (!(await repo.findBatch(tx, auth.userId, id)))
      throw new AppError('NOT_FOUND', 'Import not found.');
    return { removed: await repo.deleteBatch(tx, auth.userId, id) };
  });
}

// ── Mapping profiles ────────────────────────────────────────────────────────

const toProfileDto = (p: repo.ProfileRow): ImportProfileDto => ({
  id: p.id,
  name: p.name,
  mapping: p.mapping,
  version: p.version,
});

export async function listProfiles(db: AppDatabase, auth: AuthContext) {
  return (await withUser(db, auth, (tx) => repo.listProfiles(tx, auth.userId))).map(toProfileDto);
}

export async function createProfile(
  db: AppDatabase,
  auth: AuthContext,
  input: CreateImportProfileInput,
) {
  return withUser(db, auth, async (tx) =>
    toProfileDto(
      await withUniqueGuard(
        () =>
          repo.insertProfile(tx, { userId: auth.userId, name: input.name, mapping: input.mapping }),
        'name',
        DUPLICATE_PROFILE,
      ),
    ),
  );
}

export async function updateProfile(
  db: AppDatabase,
  auth: AuthContext,
  id: string,
  input: UpdateImportProfileInput,
) {
  const { version, ...fields } = input;
  return withUser(db, auth, async (tx) => {
    if (!(await repo.findProfile(tx, auth.userId, id)))
      throw new AppError('NOT_FOUND', 'Profile not found.');
    const row = await withUniqueGuard(
      () => repo.updateProfile(tx, auth.userId, id, version, fields),
      'name',
      DUPLICATE_PROFILE,
    );
    if (!row)
      throw new AppError(
        'CONFLICT',
        'This profile changed since you opened it. Reload and try again.',
      );
    return toProfileDto(row);
  });
}

export async function deleteProfile(db: AppDatabase, auth: AuthContext, id: string) {
  await withUser(db, auth, async (tx) => {
    if (!(await repo.deleteProfile(tx, auth.userId, id)))
      throw new AppError('NOT_FOUND', 'Profile not found.');
  });
}
