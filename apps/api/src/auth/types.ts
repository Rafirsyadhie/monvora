/** The verified identity attached to an authenticated request. */
export interface AuthContext {
  userId: string;
  email: string | null;
  /** True for "Try the demo" sessions (Supabase anonymous sign-in). */
  isAnonymous: boolean;
}

export type TokenVerifier = (token: string) => Promise<AuthContext>;
