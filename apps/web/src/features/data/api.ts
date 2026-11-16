import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateImportProfileInput,
  ImportBatchDto,
  ImportCommit,
  ImportPreview,
  ImportProfileDto,
  ImportRequest,
  ImportResult,
} from '@monvora/shared';
import { api } from '@/lib/api';
import { invalidateFinance } from '@/lib/query-keys';

export function useImportProfiles() {
  return useQuery({
    queryKey: ['import-profiles'],
    queryFn: () => api.get<ImportProfileDto[]>('/api/imports/profiles'),
  });
}

export function useImports() {
  return useQuery({
    queryKey: ['imports'],
    queryFn: () => api.get<ImportBatchDto[]>('/api/imports'),
  });
}

export function useCreateProfile() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateImportProfileInput) =>
      api.post<ImportProfileDto>('/api/imports/profiles', input),
    onSuccess: () => client.invalidateQueries({ queryKey: ['import-profiles'] }),
  });
}

export function useDeleteProfile() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/api/imports/profiles/${id}`),
    onSuccess: () => client.invalidateQueries({ queryKey: ['import-profiles'] }),
  });
}

export const usePreviewImport = () =>
  useMutation({
    mutationFn: (req: ImportRequest) => api.post<ImportPreview>('/api/imports/preview', req),
  });

export function useCommitImport() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (req: ImportCommit) => api.post<ImportResult>('/api/imports', req),
    onSuccess: () => {
      void invalidateFinance(client);
      void client.invalidateQueries({ queryKey: ['imports'] });
    },
  });
}

export function useUndoImport() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ removed: number }>(`/api/imports/${id}`),
    onSuccess: () => {
      void invalidateFinance(client);
      void client.invalidateQueries({ queryKey: ['imports'] });
    },
  });
}
