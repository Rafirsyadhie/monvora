import { useQuery } from '@tanstack/react-query';
import type { OverviewDto, OverviewPeriod } from '@monvora/shared';
import { api, queryString } from '@/lib/api';

export interface OverviewFilters {
  period: OverviewPeriod;
  from?: string;
  to?: string;
}

export const overviewQuery = (filters: OverviewFilters) => ({
  queryKey: ['overview', filters],
  queryFn: () => api.get<OverviewDto>(`/api/overview${queryString({ ...filters })}`),
});

export function useOverview(filters: OverviewFilters, { enabled = true } = {}) {
  return useQuery({
    ...overviewQuery(filters),
    enabled,
    // Keep the last statement on screen while another period loads.
    placeholderData: (previous) => previous,
  });
}
