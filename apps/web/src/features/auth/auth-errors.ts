export type AuthFailureKind =
  | 'credentials'
  | 'unconfirmed'
  | 'rate_limited'
  | 'network'
  | 'link_invalid'
  | 'weak_password'
  | 'same_password'
  | 'exists'
  | 'invalid_email'
  | 'disabled'
  | 'session'
  | 'unknown';

export interface AuthFailure {
  kind: AuthFailureKind;
  title: string;
  detail?: string;
}

/** The shape of Supabase AuthError we rely on (code is the stable part). */
export interface AuthErrorLike {
  name?: string;
  code?: string;
  status?: number;
  message?: string;
}

/**
 * Turns a Supabase Auth error into a message a person can act on. Never
 * echoes raw server text, and never reveals whether an email is registered
 * except where Supabase itself already does (sign-in with an unconfirmed email).
 */
export function describeAuthError(error: AuthErrorLike): AuthFailure {
  if (error.name === 'AuthPKCEGrantCodeExchangeError') {
    // A default-template link opened in a different browser than the one that asked.
    return {
      kind: 'link_invalid',
      title: 'This link was opened in a different browser.',
      detail: 'Open it in the browser where you started, or request a new one.',
    };
  }
  if (error.name === 'AuthRetryableFetchError' || error.status === 0) {
    return {
      kind: 'network',
      title: 'Couldn’t reach the sign-in service.',
      detail: 'Check your connection and try again.',
    };
  }

  switch (error.code) {
    case 'invalid_credentials':
      return {
        kind: 'credentials',
        title: 'That email and password don’t match.',
        detail: 'Check for typos, or reset your password.',
      };
    case 'email_not_confirmed':
      return {
        kind: 'unconfirmed',
        title: 'Confirm your email to sign in.',
        detail: 'Open the link we sent you, or send a new one.',
      };
    case 'over_email_send_rate_limit':
      return {
        kind: 'rate_limited',
        title: 'Too many emails sent.',
        detail: 'Wait a few minutes before asking for another one.',
      };
    case 'over_request_rate_limit':
      return {
        kind: 'rate_limited',
        title: 'Too many attempts.',
        detail: 'Wait a minute, then try again.',
      };
    case 'otp_expired':
    case 'flow_state_expired':
    case 'flow_state_not_found':
    case 'bad_code_verifier':
      return {
        kind: 'link_invalid',
        title: 'This link has expired or was already used.',
        detail: 'Request a new link to continue.',
      };
    case 'weak_password':
      return {
        kind: 'weak_password',
        title: 'Choose a stronger password.',
        detail: 'Use at least 8 characters with letters and numbers.',
      };
    case 'same_password':
      return {
        kind: 'same_password',
        title: 'Choose a password you haven’t used here before.',
      };
    case 'user_already_exists':
    case 'email_exists':
      return {
        kind: 'exists',
        title: 'An account with this email already exists.',
        detail: 'Sign in instead, or reset your password.',
      };
    case 'email_address_invalid':
    case 'validation_failed':
      return { kind: 'invalid_email', title: 'Enter a valid email address.' };
    case 'signup_disabled':
    case 'email_provider_disabled':
      return { kind: 'disabled', title: 'New sign-ups are paused right now.' };
    case 'session_not_found':
    case 'session_expired':
    case 'refresh_token_not_found':
    case 'refresh_token_already_used':
      return {
        kind: 'session',
        title: 'Your session ended.',
        detail: 'Sign in again to continue.',
      };
    default:
      return {
        kind: 'unknown',
        title: 'Something went wrong.',
        detail: 'Try again in a moment.',
      };
  }
}
