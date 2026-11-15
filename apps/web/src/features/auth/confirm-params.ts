/** Email link types Monvora sends: sign-up confirmation and password recovery. */
export type ConfirmOtpType = 'email' | 'signup' | 'recovery';

export type ConfirmRequest =
  | { kind: 'otp'; tokenHash: string; type: ConfirmOtpType }
  | { kind: 'code'; code: string }
  | { kind: 'error'; code: string | null; description: string | null }
  | { kind: 'missing' };

const OTP_TYPES: readonly ConfirmOtpType[] = ['email', 'signup', 'recovery'];

/**
 * Reads what an email link brought back to /auth/confirm:
 * - `token_hash` + `type` (Monvora's email templates; works on any device),
 * - `code` (Supabase's default PKCE link; only works in the browser that asked),
 * - or an error Supabase put in the query string or hash.
 */
export function parseConfirmParams(search: string, hash: string): ConfirmRequest {
  const query = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  const get = (key: string) => query.get(key) ?? fragment.get(key);

  const errorCode = get('error_code') ?? get('error');
  if (errorCode) {
    return { kind: 'error', code: errorCode, description: get('error_description') };
  }

  const tokenHash = get('token_hash');
  const type = get('type');
  if (tokenHash) {
    if (type && (OTP_TYPES as readonly string[]).includes(type)) {
      return { kind: 'otp', tokenHash, type: type as ConfirmOtpType };
    }
    return { kind: 'error', code: 'unsupported_type', description: null };
  }

  const code = get('code');
  if (code) return { kind: 'code', code };

  return { kind: 'missing' };
}
