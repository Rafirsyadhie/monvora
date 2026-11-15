import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  BudgetDetail,
  BudgetDto,
  BudgetList,
  CreateBudgetInput,
  UpdateBudgetInput,
} from '@monvora/shared';
import { api, queryString } from '@/lib/api';
import { invalidateFinance } from '@/lib/query-keys';

export function useBudgets({ includeArchived = false }: { includeArchived?: boolean } = {}) {
  return useQuery({
    queryKey: ['budgets', { includeArchived }],
    queryFn: () => api.get<BudgetList>(`/api/budgets${queryString({ includeArchived })}`),
  });
}

/** One budget, looking at the period that contains `date` (default: the current one). */
export function useBudget(id: string, date?: string) {
  return useQuery({
    queryKey: ['budget', id, date ?? 'current'],
    queryFn: () => api.get<BudgetDetail>(`/api/budgets/${id}${queryString({ date })}`),
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === id ? previous : undefined,
  });
}

function useFinanceMutation<TInput, TResult>(fn: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => invalidateFinance(queryClient) });
}

export const useCreateBudget = () =>
  useFinanceMutation((input: CreateBudgetInput) => api.post<BudgetDto>('/api/budgets', input));

export const useUpdateBudget = () =>
  useFinanceMutation(({ id, ...input }: UpdateBudgetInput & { id: string }) =>
    api.patch<BudgetDto>(`/api/budgets/${id}`, input),
  );

export const useSetBudgetArchived = () =>
  useFinanceMutation(
    ({ id, version, archived }: { id: string; version: number; archived: boolean }) =>
      api.post<BudgetDto>(`/api/budgets/${id}/${archived ? 'archive' : 'unarchive'}`, { version }),
  );

export const useDeleteBudget = () =>
  useFinanceMutation((id: string) => api.delete(`/api/budgets/${id}`));
