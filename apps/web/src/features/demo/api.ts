import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import type { MeResponse } from '@monvora/shared';
import { useAuth } from '@/features/auth/auth-provider';
import { meQueryKey } from '@/features/me/api';
import { api } from '@/lib/api';
import { getSupabase } from '@/lib/supabase';

const UNAVAILABLE = 'The demo isn’t available right now. Try again later.';
const UNREACHABLE =
  'Couldn’t reach Monvora. Check your connection (a VPN, ad blocker or network filter can block it) and try again.';

/** Normally about 1 s and 6 s; past these limits something is blocking the request. */
const SIGN_IN_LIMIT_MS = 15_000;
const SETUP_LIMIT_MS = 45_000;

/** Rejects with `message` if `work` hasn't settled within `ms`, so a stalled request never spins forever. */
function within<T>(work: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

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
      const { error } = await within(
        supabase.auth.signInAnonymously(),
        SIGN_IN_LIMIT_MS,
        UNREACHABLE,
      );
      // A network failure isn't the demo being unavailable: say what to check.
      if (error)
        throw new Error(error.name === 'AuthRetryableFetchError' ? UNREACHABLE : UNAVAILABLE);
      try {
        return await within(api.post<MeResponse>('/api/demo'), SETUP_LIMIT_MS, UNREACHABLE);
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
