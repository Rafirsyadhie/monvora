import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { AppError } from '../http/errors.js';
import type { AuthContext, TokenVerifier } from './types.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function supabaseIssuer(supabaseUrl: string): string {
  return `${supabaseUrl.replace(/\/+$/, '')}/auth/v1`;
}

/**
 * Verifies Supabase access tokens locally against the project's public
 * signing keys (JWKS). Keys are cached, so most requests make no network call.
 */
export function createSupabaseTokenVerifier(supabaseUrl: string): TokenVerifier {
  const issuer = supabaseIssuer(supabaseUrl);
  const keys = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`), {
    cacheMaxAge: 10 * 60 * 1000,
    cooldownDuration: 30 * 1000,
    timeoutDuration: 5 * 1000,
  });
  return createJwtVerifier(keys, issuer);
}

export function createJwtVerifier(keys: JWTVerifyGetKey, issuer: string): TokenVerifier {
  return async (token: string): Promise<AuthContext> => {
    let payload;
    try {
      ({ payload } = await jwtVerify(token, keys, {
        issuer,
        audience: 'authenticated',
        algorithms: ['ES256', 'RS256', 'EdDSA'],
        clockTolerance: 5,
      }));
    } catch (err) {
      if (err instanceof errors.JWKSTimeout) {
        throw new AppError('SERVICE_UNAVAILABLE', 'Sign-in service is unreachable. Try again.');
      }
      if (err instanceof errors.JOSEError) {
        throw new AppError('UNAUTHENTICATED', 'Your session is invalid or has expired.');
      }
      throw err;
    }

    if (typeof payload.sub !== 'string' || !UUID.test(payload.sub)) {
      throw new AppError('UNAUTHENTICATED', 'Your session is invalid or has expired.');
    }
    if (payload.role !== 'authenticated') {
      throw new AppError('UNAUTHENTICATED', 'Your session is invalid or has expired.');
    }

    return {
      userId: payload.sub.toLowerCase(),
      email: typeof payload.email === 'string' && payload.email ? payload.email : null,
      isAnonymous: payload.is_anonymous === true,
    };
  };
}
