import { LogOut, RotateCw } from 'lucide-react';
import { Navigate, Outlet } from 'react-router';
import { Wordmark } from '@/components/brand/wordmark';
import { Button } from '@/components/ui/button';
import { InlineAlert } from '@/components/ui/feedback';
import { useAuth } from '@/features/auth/auth-provider';
import { AuthSplash } from '@/features/auth/guards';
import { ApiError } from '@/lib/api';
import { readClientEnv } from '@/lib/env';
import { DemoSetup } from '../demo/demo-banner';
import { MeContext, useMe } from '../me/api';

/**
 * Inside the app, the profile must be loaded and onboarding finished.
 * New users go to /onboarding first (a demo finishes its setup instead);
 * everyone else gets the profile via context.
 */
export function RequireOnboarding() {
  const me = useMe();
  if (me.isPending) return <AuthSplash />;
  if (me.isError)
    return (
      <ProfileLoadError
        error={me.error}
        onRetry={() => void me.refetch()}
        retrying={me.isFetching}
      />
    );
  if (!me.data.profile.onboardingCompletedAt) {
    // Demo sessions skip the wizard: the API fills them with example data.
    return me.data.profile.isDemo ? <DemoSetup /> : <Navigate to="/onboarding" replace />;
  }
  return (
    <MeContext.Provider value={me.data}>
      <Outlet />
    </MeContext.Provider>
  );
}

export function ProfileLoadError({
  error,
  onRetry,
  retrying,
}: {
  error: Error;
  onRetry: () => void;
  retrying: boolean;
}) {
  const { signOut } = useAuth();
  const env = readClientEnv();
  const network = error instanceof ApiError && error.code === 'NETWORK_ERROR';
  const detail =
    network && import.meta.env.DEV && env.ok && env.env.apiUrl
      ? `The API at ${env.env.apiUrl} didn’t answer. Is npm run dev:api running?`
      : error.message;
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-4">
      <Wordmark />
      <InlineAlert tone="danger" title="Couldn’t load your profile">
        {detail}
        {error instanceof ApiError && error.requestId && (
          <span className="mt-1 block text-xs">Reference: {error.requestId}</span>
        )}
      </InlineAlert>
      <div className="flex gap-2">
        <Button variant="primary" onPress={onRetry} isPending={retrying}>
          <RotateCw aria-hidden className="size-4" strokeWidth={2} />
          Retry
        </Button>
        <Button variant="ghost" onPress={() => void signOut()}>
          <LogOut aria-hidden className="size-4" strokeWidth={1.75} />
          Sign out
        </Button>
      </div>
    </main>
  );
}
