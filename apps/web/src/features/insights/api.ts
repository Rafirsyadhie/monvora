import { useQuery } from '@tanstack/react-query';
import type { InsightsDto } from '@monvora/shared';
import { api } from '@/lib/api';

export function useInsights() {
  return useQuery({ queryKey: ['insights'], queryFn: () => api.get<InsightsDto>('/api/insights') });
}
