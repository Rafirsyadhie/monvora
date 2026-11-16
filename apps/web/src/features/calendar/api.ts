import { useQuery } from '@tanstack/react-query';
import type { CalendarDto } from '@monvora/shared';
import { api, queryString } from '@/lib/api';

export function useCalendar(month?: string) {
  return useQuery({
    queryKey: ['calendar', { month }],
    queryFn: () => api.get<CalendarDto>(`/api/calendar${queryString({ month })}`),
    placeholderData: (previous) => previous,
  });
}
