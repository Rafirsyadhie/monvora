import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AccountDto,
  AccountsSummary,
  CreateAccountInput,
  UpdateAccountInput,
} from '@monvora/shared';
import { api, queryString } from '@/lib/api';
import { invalidateFinance } from '@/lib/query-keys';

export function useAccounts({ includeArchived = false }: { includeArchived?: boolean } = {}) {
  return useQuery({
    queryKey: ['accounts', { includeArchived }],
    queryFn: () =>
      api.get<{ accounts: AccountDto[]; summary: AccountsSummary }>(
        `/api/accounts${queryString({ includeArchived })}`,
      ),
  });
}

export function useAccount(id: string) {
  return useQuery({
    queryKey: ['account', id],
    queryFn: () => api.get<AccountDto>(`/api/accounts/${id}`),
  });
}

function useFinanceMutation<TInput, TResult>(fn: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => invalidateFinance(queryClient),
  });
}

export const useCreateAccount = () =>
  useFinanceMutation((input: CreateAccountInput) => api.post<AccountDto>('/api/accounts', input));

export const useUpdateAccount = () =>
  useFinanceMutation(({ id, ...input }: UpdateAccountInput & { id: string }) =>
    api.patch<AccountDto>(`/api/accounts/${id}`, input),
  );

export const useSetAccountArchived = () =>
  useFinanceMutation(
    ({ id, version, archived }: { id: string; version: number; archived: boolean }) =>
      api.post<AccountDto>(`/api/accounts/${id}/${archived ? 'archive' : 'unarchive'}`, {
        version,
      }),
  );

export const useDeleteAccount = () =>
  useFinanceMutation((id: string) => api.delete(`/api/accounts/${id}`));
