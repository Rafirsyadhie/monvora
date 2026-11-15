import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { getSupabase } from '@/lib/supabase';

export type AuthState =
  | { status: 'loading' }
  | { status: 'unconfigured' }
  | { status: 'signed_out' }
  | { status: 'signed_in'; session: Session };

interface AuthContextValue {
  state: AuthState;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Tracks the Supabase session. Routing waits for the first event, so a
 * signed-in visitor never sees a flash of the sign-in page. When the signed-in
 * user changes, cached server data from the previous user is discarded.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<AuthState>(() =>
    getSupabase() ? { status: 'loading' } : { status: 'unconfigured' },
  );
  const userIdRef = useRef<string | null>(null);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUserId = session?.user.id ?? null;
      if (userIdRef.current !== nextUserId) {
        // Never show one user's cached data to another (or to nobody).
        queryClient.clear();
        userIdRef.current = nextUserId;
      }
      setState(session ? { status: 'signed_in', session } : { status: 'signed_out' });
    });
    return () => data.subscription.unsubscribe();
  }, [queryClient]);

  const signOut = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase) return;
    // "local" ends this browser's session even if the network call fails.
    await supabase.auth.signOut({ scope: 'local' });
  }, []);

  const value = useMemo(() => ({ state, signOut }), [state, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}

/** The signed-in session; only call below <RequireAuth>. */
export function useSession(): Session {
  const { state } = useAuth();
  if (state.status !== 'signed_in') throw new Error('useSession requires a signed-in user');
  return state.session;
}
