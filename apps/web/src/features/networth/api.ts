import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AssetDetail,
  AssetDto,
  CreateAssetInput,
  NetWorthDto,
  UpdateAssetInput,
  ValuationInput,
} from '@monvora/shared';
import { api, queryString } from '@/lib/api';
import { invalidateFinance } from '@/lib/query-keys';

export function useNetWorth() {
  return useQuery({
    queryKey: ['net-worth'],
    queryFn: () => api.get<NetWorthDto>('/api/net-worth'),
  });
}

export function useAssets({ includeArchived = false }: { includeArchived?: boolean } = {}) {
  return useQuery({
    queryKey: ['assets', { includeArchived }],
    queryFn: () => api.get<AssetDto[]>(`/api/assets${queryString({ includeArchived })}`),
  });
}

export function useAsset(id: string) {
  return useQuery({
    queryKey: ['asset', id],
    queryFn: () => api.get<AssetDetail>(`/api/assets/${id}`),
  });
}

function useFinanceMutation<TInput, TResult>(fn: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => invalidateFinance(queryClient) });
}

export const useCreateAsset = () =>
  useFinanceMutation((input: CreateAssetInput) => api.post<AssetDetail>('/api/assets', input));

export const useUpdateAsset = () =>
  useFinanceMutation(({ id, input }: { id: string; input: UpdateAssetInput }) =>
    api.patch<AssetDetail>(`/api/assets/${id}`, input),
  );

export const useAddValuation = () =>
  useFinanceMutation(({ id, input }: { id: string; input: ValuationInput }) =>
    api.post<AssetDetail>(`/api/assets/${id}/valuations`, input),
  );

export const useDeleteValuation = () =>
  useFinanceMutation((id: string) => api.delete<AssetDetail>(`/api/assets/valuations/${id}`));

export const useAssetArchived = () =>
  useFinanceMutation(
    ({ id, version, archived }: { id: string; version: number; archived: boolean }) =>
      api.post<AssetDetail>(`/api/assets/${id}/${archived ? 'archive' : 'unarchive'}`, {
        version,
      }),
  );

export const useDeleteAsset = () =>
  useFinanceMutation((id: string) => api.delete(`/api/assets/${id}`));
