import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ConfirmOccurrenceInput,
  CreateRecurringInput,
  OccurrenceDto,
  RecurringDetail,
  RecurringList,
  RecurringRunResult,
  UpdateRecurringInput,
} from '@monvora/shared';
import { api } from '@/lib/api';
import { invalidateFinance } from '@/lib/query-keys';

export function useRecurringList() {
  return useQuery({
    queryKey: ['recurring'],
    queryFn: () => api.get<RecurringList>('/api/recurring'),
  });
}

export function useRecurring(id: string) {
  return useQuery({
    queryKey: ['recurring-rule', id],
    queryFn: () => api.get<RecurringDetail>(`/api/recurring/${id}`),
  });
}

function useFinanceMutation<TInput, TResult>(fn: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => invalidateFinance(queryClient) });
}

export const useCreateRecurring = () =>
  useFinanceMutation((input: CreateRecurringInput) =>
    api.post<RecurringDetail>('/api/recurring', input),
  );

export const useUpdateRecurring = () =>
  useFinanceMutation(({ id, input }: { id: string; input: UpdateRecurringInput }) =>
    api.put<RecurringDetail>(`/api/recurring/${id}`, input),
  );

export const useRecurringAction = () =>
  useFinanceMutation(
    ({
      id,
      version,
      action,
    }: {
      id: string;
      version: number;
      action: 'pause' | 'resume' | 'end';
    }) => api.post<RecurringDetail>(`/api/recurring/${id}/${action}`, { version }),
  );

export const useDeleteRecurring = () =>
  useFinanceMutation((id: string) => api.delete(`/api/recurring/${id}`));

export const useConfirmOccurrence = () =>
  useFinanceMutation(({ id, input }: { id: string; input: ConfirmOccurrenceInput }) =>
    api.post<OccurrenceDto>(`/api/recurring/occurrences/${id}/confirm`, input),
  );

export const useSkipOccurrence = () =>
  useFinanceMutation((id: string) =>
    api.post<OccurrenceDto>(`/api/recurring/occurrences/${id}/skip`, {}),
  );

/** Catch-up: posts anything that came due while the app was closed. */
export const runRecurring = () => api.post<RecurringRunResult>('/api/recurring/run', {});
