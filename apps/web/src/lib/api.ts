import type { ApiErrorBody, ApiSuccess, ErrorCode } from '@monvora/shared';
import { readClientEnv } from './env';
import { getSupabase } from './supabase';

export type ClientErrorCode = ErrorCode | 'NETWORK_ERROR' | 'NOT_CONFIGURED' | 'BAD_RESPONSE';

export interface FieldIssue {
  path: string;
  message: string;
}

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

  /** Field-level issues from a 400/409 response, if any. */
  get fieldIssues(): FieldIssue[] {
    return Array.isArray(this.details)
      ? (this.details as FieldIssue[]).filter((d) => d && typeof d.path === 'string')
      : [];
  }
}

/**
 * Calls the Monvora API with the current access token and unwraps the
 * `{ data }` envelope. Failures become ApiError with the server's code and
 * message, so screens can show something specific.
 */
/** fetch() with the current access token; network problems become ApiError. */
async function authorizedFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const config = readClientEnv();
  const supabase = getSupabase();
  if (!config.ok || !supabase) {
    throw new ApiError('NOT_CONFIGURED', 'Monvora is not configured yet.', 0);
  }
  const { data } = await supabase.auth.getSession();
  const headers = new Headers(init.headers);
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (data.session) headers.set('Authorization', `Bearer ${data.session.access_token}`);
  try {
    return await fetch(`${config.env.apiUrl}${path}`, { ...init, headers });
  } catch {
    throw new ApiError('NETWORK_ERROR', 'Couldn’t reach Monvora. Check your connection.', 0);
  }
}

/** Turns a failed response into an ApiError with the server's code and message. */
async function failure(response: Response): Promise<ApiError> {
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Non-JSON response (proxy error page, empty body).
  }
  const error = (body as Partial<ApiErrorBody> | null)?.error;
  return new ApiError(
    error?.code ?? (response.status >= 500 ? 'INTERNAL_ERROR' : 'BAD_RESPONSE'),
    error?.message ?? 'Something went wrong on our side.',
    response.status,
    error?.requestId,
    error?.details,
  );
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await authorizedFetch(path, init);
  if (response.status === 204) return undefined as T;
  if (!response.ok) throw await failure(response);

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Handled below.
  }

  if (!body || typeof body !== 'object' || !('data' in body)) {
    throw new ApiError('BAD_RESPONSE', 'The server sent an unexpected response.', response.status);
  }
  return (body as ApiSuccess<T>).data;
}

/** A file from the API (CSV, JSON export) with the name the server suggests. */
export async function apiDownload(path: string): Promise<{ blob: Blob; filename: string }> {
  const response = await authorizedFetch(path, { headers: { Accept: '*/*' } });
  if (!response.ok) throw await failure(response);
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? 'monvora-download';
  return { blob: await response.blob(), filename };
}

/** Hands a file to the browser's download. */
export function saveFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const api = {
  get: <T>(path: string) => apiFetch<T>(path),
  post: <T>(path: string, body?: unknown) =>
    apiFetch<T>(path, { method: 'POST', body: JSON.stringify(body ?? {}) }),
  patch: <T>(path: string, body: unknown) =>
    apiFetch<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  put: <T>(path: string, body: unknown) =>
    apiFetch<T>(path, { method: 'PUT', body: JSON.stringify(body) }),
  delete: <T = void>(path: string) => apiFetch<T>(path, { method: 'DELETE' }),
};

/**
 * Maps server field issues onto form field names. `rename` translates API
 * paths to form names (e.g. 'firstAccount.name' → 'accountName').
 */
export function fieldErrorsFrom(
  error: unknown,
  rename: Record<string, string> = {},
): Record<string, string> {
  if (!(error instanceof ApiError)) return {};
  const out: Record<string, string> = {};
  for (const issue of error.fieldIssues) {
    const key = rename[issue.path] ?? issue.path;
    out[key] ??= issue.message;
  }
  return out;
}

/** Builds a query string from defined values only. */
export function queryString(params: Record<string, string | number | boolean | undefined | null>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}
