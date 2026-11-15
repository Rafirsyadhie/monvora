import { z } from 'zod';
import { CATEGORY_KINDS, type CategoryKind } from './enums.js';

export const categoryNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter a name.')
  .max(40, 'Use 40 characters or fewer.');

export const createCategorySchema = z
  .object({
    name: categoryNameSchema,
    kind: z.enum(CATEGORY_KINDS),
    /** One level of nesting: the parent must be a top-level category of the same kind. */
    parentId: z.uuid().nullable().optional(),
  })
  .strict();
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = z
  .object({
    version: z.number().int().positive(),
    name: categoryNameSchema.optional(),
    parentId: z.uuid().nullable().optional(),
  })
  .strict();
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export const reassignCategorySchema = z
  .object({
    toCategoryId: z.uuid(),
    /** Archive the emptied category afterwards. */
    archive: z.boolean().optional(),
  })
  .strict();
export type ReassignCategoryInput = z.infer<typeof reassignCategorySchema>;

export interface CategoryDto {
  id: string;
  name: string;
  kind: CategoryKind;
  parentId: string | null;
  /** Key of a built-in default, e.g. "groceries"; null for categories you made. */
  systemKey: string | null;
  sortOrder: number;
  archivedAt: string | null;
  /** Transactions filed directly under this category. */
  transactionCount: number;
  version: number;
}
