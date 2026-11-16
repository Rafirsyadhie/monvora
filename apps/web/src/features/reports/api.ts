import { useQuery } from '@tanstack/react-query';
import type { ReportDto, ReportPeriod } from '@monvora/shared';
import { api, queryString } from '@/lib/api';

export function useReport(filters: { period: ReportPeriod; month?: string; year?: number }) {
  return useQuery({
    queryKey: ['report', filters],
    queryFn: () => api.get<ReportDto>(`/api/reports${queryString({ ...filters })}`),
    placeholderData: (previous) => previous,
  });
}
