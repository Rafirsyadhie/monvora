import type { CategoryDto, CategoryKind } from '@monvora/shared';

export interface CategoryOption {
  id: string;
  /** "Groceries" or "Groceries › Fresh market". */
  label: string;
  /** The category's own name. */
  name: string;
  parentId: string | null;
  archived: boolean;
}

/**
 * Categories of one kind as a flat list, each parent followed by its
 * subcategories. Archived ones are left out unless named in `keep` (so an
 * existing transaction can still show its archived category).
 */
export function categoryOptions(
  categories: readonly CategoryDto[],
  kind: CategoryKind,
  keep: readonly (string | null | undefined)[] = [],
): CategoryOption[] {
  const visible = (c: CategoryDto) => !c.archivedAt || keep.includes(c.id);
  const byOrder = (a: CategoryDto, b: CategoryDto) =>
    a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);
  const ofKind = categories.filter((c) => c.kind === kind);
  const options: CategoryOption[] = [];
  for (const parent of ofKind.filter((c) => !c.parentId).sort(byOrder)) {
    if (visible(parent)) {
      options.push({
        id: parent.id,
        label: parent.name,
        name: parent.name,
        parentId: null,
        archived: Boolean(parent.archivedAt),
      });
    }
    for (const child of ofKind.filter((c) => c.parentId === parent.id).sort(byOrder)) {
      if (visible(child)) {
        options.push({
          id: child.id,
          label: `${parent.name} › ${child.name}`,
          name: child.name,
          parentId: parent.id,
          archived: Boolean(child.archivedAt),
        });
      }
    }
  }
  return options;
}
