import type {
  CategoryDto,
  CreateCategoryInput,
  ReassignCategoryInput,
  UpdateCategoryInput,
} from '@monvora/shared';
import type { AuthContext } from '../../auth/types.js';
import type { AppDatabase, AppTransaction } from '../../db/client.js';
import { withUser } from '../../db/rls.js';
import { withUniqueGuard } from '../../http/db-errors.js';
import { AppError, pgErrorCode } from '../../http/errors.js';
import * as repo from './categories.repository.js';

const DUPLICATE_NAME = 'There’s already a category with this name here.';

export function toCategoryDto(row: repo.CategoryWithCount): CategoryDto {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    parentId: row.parentId,
    systemKey: row.systemKey,
    sortOrder: row.sortOrder,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    transactionCount: row.transactionCount,
    version: row.version,
  };
}

async function requireCategory(tx: AppTransaction, userId: string, id: string) {
  const row = await repo.findCategory(tx, userId, id);
  if (!row) throw new AppError('NOT_FOUND', 'Category not found.');
  return row;
}

function fieldError(path: string, message: string): never {
  throw new AppError('VALIDATION_ERROR', message, [{ path, message }]);
}

/** A valid parent: yours, active, top-level and of the same kind. */
async function checkParent(
  tx: AppTransaction,
  userId: string,
  parentId: string,
  kind: string,
  selfId?: string,
) {
  if (parentId === selfId) fieldError('parentId', 'A category can’t be its own parent.');
  const parent = await repo.findCategory(tx, userId, parentId);
  if (!parent) fieldError('parentId', 'That parent category doesn’t exist.');
  if (parent.archivedAt) fieldError('parentId', 'That parent category is archived.');
  if (parent.kind !== kind)
    fieldError('parentId', 'The parent must be the same kind (income or expense).');
  if (parent.parentId) fieldError('parentId', 'Subcategories can’t have their own subcategories.');
}

export async function listCategories(db: AppDatabase, auth: AuthContext, includeArchived: boolean) {
  return withUser(db, auth, async (tx) =>
    (await repo.listCategories(tx, auth.userId, includeArchived)).map(toCategoryDto),
  );
}

export async function createCategory(
  db: AppDatabase,
  auth: AuthContext,
  input: CreateCategoryInput,
): Promise<CategoryDto> {
  return withUser(db, auth, async (tx) => {
    if (input.parentId) await checkParent(tx, auth.userId, input.parentId, input.kind);
    const row = await withUniqueGuard(
      async () =>
        repo.insertCategory(tx, {
          userId: auth.userId,
          kind: input.kind,
          name: input.name,
          parentId: input.parentId ?? null,
          sortOrder: (await repo.maxSortOrder(tx, auth.userId)) + 1,
        }),
      'name',
      DUPLICATE_NAME,
    );
    return toCategoryDto(await requireCategory(tx, auth.userId, row.id));
  });
}

async function applyUpdate(
  tx: AppTransaction,
  userId: string,
  id: string,
  version: number,
  patch: Partial<repo.NewCategory>,
) {
  const updated = await withUniqueGuard(
    () => repo.updateCategory(tx, userId, id, version, patch),
    'name',
    DUPLICATE_NAME,
  );
  if (!updated) {
    await requireCategory(tx, userId, id);
    throw new AppError(
      'CONFLICT',
      'This category changed since you opened it. Reload and try again.',
    );
  }
  return toCategoryDto(await requireCategory(tx, userId, id));
}

export async function updateCategory(
  db: AppDatabase,
  auth: AuthContext,
  id: string,
  input: UpdateCategoryInput,
): Promise<CategoryDto> {
  return withUser(db, auth, async (tx) => {
    const current = await requireCategory(tx, auth.userId, id);
    if (input.parentId) {
      await checkParent(tx, auth.userId, input.parentId, current.kind, id);
      if ((await repo.childCount(tx, auth.userId, id)) > 0) {
        fieldError(
          'parentId',
          'This category has subcategories, so it has to stay at the top level.',
        );
      }
    }
    return applyUpdate(tx, auth.userId, id, input.version, {
      ...(input.name !== undefined && { name: input.name }),
      ...(input.parentId !== undefined && { parentId: input.parentId }),
    });
  });
}

export async function setArchived(
  db: AppDatabase,
  auth: AuthContext,
  id: string,
  version: number,
  archived: boolean,
): Promise<CategoryDto> {
  return withUser(db, auth, async (tx) => {
    const current = await requireCategory(tx, auth.userId, id);
    if (current.version !== version) {
      throw new AppError(
        'CONFLICT',
        'This category changed since you opened it. Reload and try again.',
      );
    }
    if (Boolean(current.archivedAt) === archived) return toCategoryDto(current);
    if (!archived && current.parentId) {
      const parent = await requireCategory(tx, auth.userId, current.parentId);
      if (parent.archivedAt) {
        throw new AppError(
          'CONFLICT',
          `Restore “${parent.name}” first; this is one of its subcategories.`,
        );
      }
    }
    await withUniqueGuard(
      () => repo.setArchivedWithChildren(tx, auth.userId, id, archived ? new Date() : null),
      'name',
      'An active category already uses this name. Rename one of them first.',
    );
    return toCategoryDto(await requireCategory(tx, auth.userId, id));
  });
}

/**
 * Moves every transaction filed under a category (and its subcategories) to
 * another category of the same kind, optionally archiving the source.
 */
export async function reassignCategory(
  db: AppDatabase,
  auth: AuthContext,
  id: string,
  input: ReassignCategoryInput,
): Promise<{ moved: number; category: CategoryDto }> {
  return withUser(db, auth, async (tx) => {
    const source = await requireCategory(tx, auth.userId, id);
    if (input.toCategoryId === id) fieldError('toCategoryId', 'Choose a different category.');
    const target = await repo.findCategory(tx, auth.userId, input.toCategoryId);
    if (!target) fieldError('toCategoryId', 'That category doesn’t exist.');
    if (target.archivedAt) fieldError('toCategoryId', 'That category is archived.');
    if (target.kind !== source.kind) {
      fieldError('toCategoryId', 'Transactions can only move to a category of the same kind.');
    }
    const children = (await repo.listCategories(tx, auth.userId, true)).filter(
      (c) => c.parentId === id,
    );
    if (children.some((c) => c.id === target.id)) {
      fieldError('toCategoryId', 'Choose a category outside this one.');
    }
    const moved = await repo.moveTransactions(
      tx,
      auth.userId,
      [id, ...children.map((c) => c.id)],
      target.id,
    );
    if (input.archive && !source.archivedAt) {
      await repo.setArchivedWithChildren(tx, auth.userId, id, new Date());
    }
    return { moved, category: toCategoryDto(await requireCategory(tx, auth.userId, id)) };
  });
}

export async function deleteCategory(
  db: AppDatabase,
  auth: AuthContext,
  id: string,
): Promise<void> {
  await withUser(db, auth, async (tx) => {
    const current = await requireCategory(tx, auth.userId, id);
    if (current.transactionCount > 0) {
      throw new AppError(
        'CONFLICT',
        'This category has transactions. Move them to another category first, or archive it to keep the history.',
      );
    }
    if ((await repo.childCount(tx, auth.userId, id)) > 0) {
      throw new AppError('CONFLICT', 'Delete or move its subcategories first.');
    }
    try {
      await repo.deleteCategory(tx, auth.userId, id);
    } catch (error) {
      if (pgErrorCode(error) === '23503') {
        throw new AppError(
          'CONFLICT',
          'This category is used by a budget or a recurring transaction. Archive it instead to keep the history.',
        );
      }
      throw error;
    }
  });
}
