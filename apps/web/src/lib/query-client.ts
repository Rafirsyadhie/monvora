import { QueryClient, type FetchQueryOptions } from '@tanstack/react-query';
import { ApiError } from './api';
import { getSupabase } from './supabase';

/** The app's one query cache; route loaders use it to start requests early. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Retry transient failures only; a 4xx won't fix itself.
      retry: (failureCount, error) =>
        failureCount < 2 &&
        !(error instanceof ApiError && error.status >= 400 && error.status < 500),
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    },
  },
});

/**
 * Starts a request early (from a route loader) when someone is signed in.
 * Signed-out visitors are about to be sent to sign-in, so nothing is asked
 * for. Never blocks the navigation and never fails it.
 */
export function prefetchWhenSignedIn<T>(options: FetchQueryOptions<T>) {
  void (async () => {
    try {
      const { data } = (await getSupabase()?.auth.getSession()) ?? { data: { session: null } };
      if (data.session) await queryClient.prefetchQuery(options);
    } catch {
      // The page asks again when it renders.
    }
  })();
}
