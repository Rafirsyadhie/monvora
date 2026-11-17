import { createContext, useContext } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  todayIn,
  type CompleteOnboardingInput,
  type CurrencyCode,
  type MeResponse,
  type UpdateMeInput,
} from '@monvora/shared';
import { api } from '@/lib/api';
import { dateLocaleFor } from '@/lib/dates';

export const meQueryKey = ['me'] as const;

export const meQuery = {
  queryKey: meQueryKey,
  queryFn: () => api.get<MeResponse>('/api/me'),
  staleTime: 60_000,
};

export function useMe() {
  return useQuery(meQuery);
}

export function useUpdateMe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateMeInput) => api.patch<MeResponse>('/api/me', input),
    onSuccess: (me) => queryClient.setQueryData(meQueryKey, me),
  });
}

/**
 * `onCompleted` runs before the cached profile updates, from the hook itself,
 * so it still fires after the wizard unmounts (mutate-level callbacks don't).
 */
export function useCompleteOnboarding({ onCompleted }: { onCompleted?: () => void } = {}) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CompleteOnboardingInput) =>
      api.post<{ me: MeResponse; accountId: string }>('/api/onboarding', input),
    onSuccess: (result) => {
      onCompleted?.();
      queryClient.setQueryData(meQueryKey, result.me);
      void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
    },
  });
}

/** The loaded profile, provided by <RequireOnboarding> to everything inside the app shell. */
export const MeContext = createContext<MeResponse | null>(null);

export function useProfile(): MeResponse {
  const me = useContext(MeContext);
  if (!me) throw new Error('useProfile must be used inside the app shell');
  return me;
}

export interface FormatContext {
  currency: CurrencyCode;
  locale: string;
  dateLocale: string;
  timezone: string;
  weekStartsOn: number;
  /** Today in the user's time zone, 'YYYY-MM-DD'. */
  today: string;
}

/** Currency, number format and calendar settings for the signed-in user. */
export function useFormat(): FormatContext {
  const { profile } = useProfile();
  return {
    currency: profile.baseCurrency,
    locale: profile.numberLocale,
    dateLocale: dateLocaleFor(profile.numberLocale),
    timezone: profile.timezone,
    weekStartsOn: profile.weekStartsOn,
    today: todayIn(profile.timezone),
  };
}
