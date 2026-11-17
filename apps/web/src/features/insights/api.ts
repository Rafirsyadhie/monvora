import { useQuery } from '@tanstack/react-query';
import type { InsightsDto } from '@monvora/shared';
import { api } from '@/lib/api';

export const insightsQuery = {
  queryKey: ['insights'],
  queryFn: () => api.get<InsightsDto>('/api/insights'),
};

export function useInsights() {
  return useQuery(insightsQuery);
}
