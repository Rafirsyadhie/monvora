import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateTransactionInput,
  CurrencyCode,
  ExchangeRateQuote,
  ListTransactionsQuery,
  TransactionDto,
  TransactionList,
  UpdateTransactionInput,
} from '@monvora/shared';
import { api, queryString } from '@/lib/api';
import { invalidateFinance } from '@/lib/query-keys';

export type TransactionFilters = Partial<Omit<ListTransactionsQuery, 'cursor'>>;

/** Pages of transactions; totals and filters are the same on every page. */
export function useTransactions(filters: TransactionFilters, { enabled = true } = {}) {
  return useInfiniteQuery({
    queryKey: ['transactions', filters],
    enabled,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api.get<TransactionList>(
        `/api/transactions${queryString({ ...filters, cursor: pageParam ?? undefined })}`,
      ),
    getNextPageParam: (last) => last.nextCursor,
  });
}

function useFinanceMutation<TInput, TResult>(fn: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => invalidateFinance(queryClient) });
}

export const useCreateTransaction = () =>
  useFinanceMutation((input: CreateTransactionInput) =>
    api.post<TransactionDto>('/api/transactions', input),
  );

export const useUpdateTransaction = () =>
  useFinanceMutation(({ id, input }: { id: string; input: UpdateTransactionInput }) =>
    api.put<TransactionDto>(`/api/transactions/${id}`, input),
  );

export const useDeleteTransaction = () =>
  useFinanceMutation(({ id, version }: { id: string; version: number }) =>
    api.delete(`/api/transactions/${id}${queryString({ version })}`),
  );

/** The fields that recreate a transaction (for undoing a delete, or duplicating). */
export function toInput(t: TransactionDto): CreateTransactionInput {
  const common = {
    accountId: t.account.id,
    amount: t.amount,
    occurredOn: t.occurredOn,
    description: t.description,
    notes: t.notes,
  };
  if (t.type === 'transfer') {
    return {
      type: 'transfer',
      counterAccountId: t.counterAccount!.id,
      // Across currencies, what arrived must be kept too.
      ...(t.counterCurrency && t.counterCurrency !== t.currency && t.counterAmount
        ? { counterAmount: t.counterAmount }
        : {}),
      ...common,
    };
  }
  return { type: t.type, categoryId: t.category!.id, ...common };
}

/** The ECB rate for a pair on a day, for previews. Errors (503) mean "no rate right now". */
export function useRateQuote(from: CurrencyCode, to: CurrencyCode, date: string, enabled: boolean) {
  return useQuery({
    queryKey: ['rate-quote', from, to, date],
    queryFn: () =>
      api.get<ExchangeRateQuote>(`/api/exchange-rates/quote${queryString({ from, to, date })}`),
    enabled: enabled && from !== to && Boolean(date),
    staleTime: 60 * 60 * 1000,
    retry: false,
  });
}

export const useConvertMissing = () =>
  useFinanceMutation(() =>
    api.post<{ converted: number; remaining: number }>('/api/transactions/convert-missing', {}),
  );
