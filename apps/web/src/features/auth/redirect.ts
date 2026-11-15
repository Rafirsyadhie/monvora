export const DEFAULT_SIGNED_IN_PATH = '/app';

const AUTH_PATHS = ['/sign-in', '/sign-up', '/forgot-password', '/reset-password', '/auth/'];

/** A single-slash absolute path with no backslashes or control characters. */
function isPlainPath(value: string): boolean {
  const hasControlChar = [...value].some((c) => c.charCodeAt(0) < 0x20 || c === '\u007f');
  return /^\/(?![/\\])/.test(value) && !value.includes('\\') && !hasControlChar;
}

/**
 * Sanitizes a post-sign-in `next` parameter. Only same-origin paths are
 * allowed, so a crafted link can't bounce users to another site after they
 * sign in (open redirect). Auth pages fall back to the default to avoid loops.
 */
export function safeNext(value: string | null | undefined): string {
  if (!value) return DEFAULT_SIGNED_IN_PATH;
  // Must be a single-slash absolute path: rejects "//evil.com", "/\evil.com",
  // "https://…", "javascript:…" and anything with control characters.
  if (!isPlainPath(value)) return DEFAULT_SIGNED_IN_PATH;
  let pathname: string;
  try {
    const url = new URL(value, 'https://monvora.invalid');
    if (url.origin !== 'https://monvora.invalid') return DEFAULT_SIGNED_IN_PATH;
    pathname = url.pathname;
    // Encoded tricks ("/%2F/evil", "/%5Cevil", "/%0d%0a…") are rejected too.
    if (!isPlainPath(decodeURIComponent(pathname))) return DEFAULT_SIGNED_IN_PATH;
    value = `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return DEFAULT_SIGNED_IN_PATH;
  }
  if (AUTH_PATHS.some((p) => pathname === p || pathname.startsWith(p))) {
    return DEFAULT_SIGNED_IN_PATH;
  }
  return value;
}
