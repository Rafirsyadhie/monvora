import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CategoryDto,
  CreateCategoryInput,
  ReassignCategoryInput,
  UpdateCategoryInput,
} from '@monvora/shared';
import { api, queryString } from '@/lib/api';
import { invalidateFinance } from '@/lib/query-keys';

export function useCategories({ includeArchived = false }: { includeArchived?: boolean } = {}) {
  return useQuery({
    queryKey: ['categories', { includeArchived }],
    queryFn: async () =>
      (
        await api.get<{ categories: CategoryDto[] }>(
          `/api/categories${queryString({ includeArchived })}`,
        )
      ).categories,
  });
}

function useFinanceMutation<TInput, TResult>(fn: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => invalidateFinance(queryClient) });
}

export const useCreateCategory = () =>
  useFinanceMutation((input: CreateCategoryInput) =>
    api.post<CategoryDto>('/api/categories', input),
  );

export const useUpdateCategory = () =>
  useFinanceMutation(({ id, ...input }: UpdateCategoryInput & { id: string }) =>
    api.patch<CategoryDto>(`/api/categories/${id}`, input),
  );

export const useSetCategoryArchived = () =>
  useFinanceMutation(
    ({ id, version, archived }: { id: string; version: number; archived: boolean }) =>
      api.post<CategoryDto>(`/api/categories/${id}/${archived ? 'archive' : 'unarchive'}`, {
        version,
      }),
  );

export const useReassignCategory = () =>
  useFinanceMutation(({ id, ...input }: ReassignCategoryInput & { id: string }) =>
    api.post<{ moved: number; category: CategoryDto }>(`/api/categories/${id}/reassign`, input),
  );

export const useDeleteCategory = () =>
  useFinanceMutation((id: string) => api.delete(`/api/categories/${id}`));

/** Top-level categories followed by their subcategories, for lists and pickers. */
export function categoryTree(categories: CategoryDto[]) {
  const tops = categories.filter((c) => !c.parentId);
  return tops.map((top) => ({ ...top, children: categories.filter((c) => c.parentId === top.id) }));
}

/** "Parent › Child" label for a category, using the full list to find the parent. */
export function categoryLabel(category: CategoryDto, all: CategoryDto[]) {
  const parent = category.parentId ? all.find((c) => c.id === category.parentId) : undefined;
  return parent ? `${parent.name} › ${category.name}` : category.name;
}
