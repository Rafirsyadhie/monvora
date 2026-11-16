import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ContributionInput,
  CreateGoalInput,
  GoalDetail,
  GoalList,
  UpdateGoalInput,
} from '@monvora/shared';
import { api, queryString } from '@/lib/api';
import { invalidateFinance } from '@/lib/query-keys';

export function useGoals({ includeArchived = false }: { includeArchived?: boolean } = {}) {
  return useQuery({
    queryKey: ['goals', { includeArchived }],
    queryFn: () => api.get<GoalList>(`/api/goals${queryString({ includeArchived })}`),
  });
}

export function useGoal(id: string) {
  return useQuery({
    queryKey: ['goal', id],
    queryFn: () => api.get<GoalDetail>(`/api/goals/${id}`),
  });
}

function useFinanceMutation<TInput, TResult>(fn: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => invalidateFinance(queryClient) });
}

export const useCreateGoal = () =>
  useFinanceMutation((input: CreateGoalInput) => api.post<GoalDetail>('/api/goals', input));

export const useUpdateGoal = () =>
  useFinanceMutation(({ id, input }: { id: string; input: UpdateGoalInput }) =>
    api.patch<GoalDetail>(`/api/goals/${id}`, input),
  );

export const useContribute = () =>
  useFinanceMutation(({ id, input }: { id: string; input: ContributionInput }) =>
    api.post<GoalDetail>(`/api/goals/${id}/contributions`, input),
  );

export const useDeleteContribution = () =>
  useFinanceMutation((id: string) => api.delete<GoalDetail>(`/api/goals/contributions/${id}`));

export const useGoalArchived = () =>
  useFinanceMutation(
    ({ id, version, archived }: { id: string; version: number; archived: boolean }) =>
      api.post<GoalDetail>(`/api/goals/${id}/${archived ? 'archive' : 'unarchive'}`, { version }),
  );

export const useDeleteGoal = () =>
  useFinanceMutation((id: string) => api.delete(`/api/goals/${id}`));
