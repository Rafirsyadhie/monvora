import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import type { MeResponse } from '@monvora/shared';
import { useAuth } from '@/features/auth/auth-provider';
import { meQueryKey } from '@/features/me/api';
import { api } from '@/lib/api';
import { getSupabase } from '@/lib/supabase';

const UNAVAILABLE = 'The demo isn’t available right now. Try again later.';

/**
 * "Try the demo": an anonymous Supabase session, then the API fills it with
 * example data. If the second step fails, the empty session is dropped so the
 * visitor isn't left signed in to nothing.
 */
export function useStartDemo() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: async () => {
      const supabase = getSupabase();
      if (!supabase) throw new Error(UNAVAILABLE);
      const { error } = await supabase.auth.signInAnonymously();
      if (error) throw new Error(UNAVAILABLE);
      try {
        return await api.post<MeResponse>('/api/demo');
      } catch (failure) {
        await supabase.auth.signOut({ scope: 'local' });
        throw failure;
      }
    },
    onSuccess: (me) => {
      queryClient.setQueryData(meQueryKey, me);
      void navigate('/app');
    },
  });
}

/** Finishes a demo whose setup was interrupted (the session exists, the data doesn't). */
export function useResumeDemo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<MeResponse>('/api/demo'),
    onSuccess: (me) => queryClient.setQueryData(meQueryKey, me),
  });
}

/**
 * Leaving deletes the demo straight away (the daily job would otherwise do it
 * within a day), then ends the session and lands on `next`.
 */
export function useEndDemo() {
  const { signOut } = useAuth();
  return useMutation({
    mutationFn: async (next: '/' | '/sign-up') => {
      try {
        await api.delete('/api/demo');
      } catch {
        // Still leave: the daily job deletes demos that are left behind.
      }
      await signOut({ to: next });
    },
  });
}
