import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router';
import { Wordmark } from '@/components/brand/wordmark';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from './auth-provider';
import { DEFAULT_SIGNED_IN_PATH, safeNext } from './redirect';

/** Held while the stored session is read (usually a single frame). */
export function AuthSplash() {
  return (
    <div
      className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-canvas"
      aria-busy="true"
    >
      <Wordmark />
      <Spinner label="Loading" className="text-ink-subtle" />
    </div>
  );
}

/** Protected area: signed-out visitors go to sign-in and come back afterwards. */
export function RequireAuth() {
  const { state, exitTo } = useAuth();
  const location = useLocation();
  if (state.status === 'loading') return <AuthSplash />;
  if (state.status !== 'signed_in') {
    if (exitTo) return <Navigate to={exitTo} replace />;
    const here = `${location.pathname}${location.search}`;
    const target =
      here === DEFAULT_SIGNED_IN_PATH ? '/sign-in' : `/sign-in?next=${encodeURIComponent(here)}`;
    return <Navigate to={target} replace />;
  }
  return <Outlet />;
}

/** Sign-in/sign-up pages: a signed-in visitor goes straight to where they were heading. */
export function RedirectIfSignedIn() {
  const { state } = useAuth();
  const [params] = useSearchParams();
  if (state.status === 'loading') return <AuthSplash />;
  if (state.status === 'signed_in') return <Navigate to={safeNext(params.get('next'))} replace />;
  return <Outlet />;
}
