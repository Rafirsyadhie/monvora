import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './api';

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
