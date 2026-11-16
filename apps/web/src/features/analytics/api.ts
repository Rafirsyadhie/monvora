import { useQuery } from '@tanstack/react-query';
import type { AnalyticsDto, AnalyticsRange } from '@monvora/shared';
import { api, queryString } from '@/lib/api';

export function useAnalytics(filters: { months: AnalyticsRange; month?: string }) {
  return useQuery({
    queryKey: ['analytics', filters],
    queryFn: () => api.get<AnalyticsDto>(`/api/analytics${queryString({ ...filters })}`),
    // Keep the last view on screen while another range loads.
    placeholderData: (previous) => previous,
  });
}
