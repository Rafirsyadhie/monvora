import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  DebtDetail,
  DebtList,
  DebtPaymentDto,
  DebtPaymentInput,
  DebtTermsDto,
  DebtTermsInput,
} from '@monvora/shared';
import { api, queryString } from '@/lib/api';
import { invalidateFinance } from '@/lib/query-keys';

export function useDebts() {
  return useQuery({ queryKey: ['debts'], queryFn: () => api.get<DebtList>('/api/debts') });
}

/** One debt; `payment` asks for a payoff estimate at another monthly amount. */
export function useDebt(id: string, payment?: string) {
  return useQuery({
    queryKey: ['debt', id, payment ?? 'minimum'],
    queryFn: () => api.get<DebtDetail>(`/api/debts/${id}${queryString({ payment })}`),
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === id ? previous : undefined,
  });
}

function useFinanceMutation<TInput, TResult>(fn: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => invalidateFinance(queryClient) });
}

export const useSaveTerms = () =>
  useFinanceMutation(({ id, input }: { id: string; input: DebtTermsInput }) =>
    api.put<DebtTermsDto>(`/api/debts/${id}/terms`, input),
  );

export const useRemoveTerms = () =>
  useFinanceMutation((id: string) => api.delete(`/api/debts/${id}/terms`));

export const useRecordPayment = () =>
  useFinanceMutation(({ id, input }: { id: string; input: DebtPaymentInput }) =>
    api.post<DebtPaymentDto>(`/api/debts/${id}/payments`, input),
  );

export const useDeletePayment = () =>
  useFinanceMutation((paymentId: string) => api.delete(`/api/debts/payments/${paymentId}`));
