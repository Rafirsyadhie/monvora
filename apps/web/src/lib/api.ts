import type { ApiErrorBody, ApiSuccess, ErrorCode } from '@monvora/shared';
import { readClientEnv } from './env';
import { getSupabase } from './supabase';

export type ClientErrorCode = ErrorCode | 'NETWORK_ERROR' | 'NOT_CONFIGURED' | 'BAD_RESPONSE';

export class ApiError extends Error {
  constructor(
    readonly code: ClientErrorCode,
    message: string,
    readonly status: number,
    readonly requestId?: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/**
 * Calls the Monvora API with the current access token and unwraps the
 * `{ data }` envelope. Failures become ApiError with the server's code and
 * message, so screens can show something specific.
 */
export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const config = readClientEnv();
  const supabase = getSupabase();
  if (!config.ok || !supabase) {
    throw new ApiError('NOT_CONFIGURED', 'Monvora is not configured yet.', 0);
  }

  const { data } = await supabase.auth.getSession();
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (data.session) headers.set('Authorization', `Bearer ${data.session.access_token}`);

  let response: Response;
  try {
    response = await fetch(`${config.env.apiUrl}${path}`, { ...init, headers });
  } catch {
    throw new ApiError('NETWORK_ERROR', 'Couldn’t reach Monvora. Check your connection.', 0);
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Non-JSON response (proxy error page, empty body); handled below.
  }

  if (!response.ok) {
    const error = (body as Partial<ApiErrorBody> | null)?.error;
    throw new ApiError(
      error?.code ?? (response.status >= 500 ? 'INTERNAL_ERROR' : 'BAD_RESPONSE'),
      error?.message ?? 'Something went wrong on our side.',
      response.status,
      error?.requestId,
      error?.details,
    );
  }

  if (!body || typeof body !== 'object' || !('data' in body)) {
    throw new ApiError('BAD_RESPONSE', 'The server sent an unexpected response.', response.status);
  }
  return (body as ApiSuccess<T>).data;
}
