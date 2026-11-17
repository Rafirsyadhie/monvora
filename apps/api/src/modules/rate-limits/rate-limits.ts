import { createHmac } from 'node:crypto';
import { lt, sql } from 'drizzle-orm';
import type { Request } from 'express';
import type { AppDatabase } from '../../db/client.js';
import { rateLimits } from '../../db/schema/index.js';

/**
 * The client's network address. On Vercel the edge sets `x-real-ip` and
 * overwrites any value a client sends, so it can be trusted there; anywhere
 * else (local development, tests) only the socket address is used.
 */
export function clientAddress(req: Request): string {
  const forwarded = req.headers['x-real-ip'];
  if (process.env.VERCEL === '1' && typeof forwarded === 'string' && forwarded) return forwarded;
  return req.socket.remoteAddress ?? 'unknown';
}

/** IPv6 clients usually hold a whole /64, so they are counted by that prefix. */
export function networkOf(address: string): string {
  const ip = address.replace(/^::ffff:/, '');
  if (!ip.includes(':')) return ip;
  const [head = '', tail = ''] = ip.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = ip.includes('::')
    ? [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right]
    : left;
  return `${groups
    .slice(0, 4)
    .map((g) => g.toLowerCase().replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}

/** A keyed hash, so stored keys can't be turned back into addresses. */
function keyFor(value: string): string {
  const secret = process.env.RATE_LIMIT_SECRET || process.env.CRON_SECRET || 'monvora-local';
  return createHmac('sha256', secret).update(value).digest('hex');
}

export interface WindowResult {
  allowed: boolean;
  /** Seconds until the window resets (for Retry-After). */
  retryAfter: number;
}

/**
 * Counts one hit in the current fixed window (one atomic upsert, so it holds
 * across concurrent requests and serverless instances) and says whether it
 * is within `limit`.
 */
export async function hitWindow(
  db: AppDatabase,
  options: { bucket: string; subject: string; limit: number; windowMs: number; now?: Date },
): Promise<WindowResult> {
  const now = (options.now ?? new Date()).getTime();
  const windowStart = new Date(Math.floor(now / options.windowMs) * options.windowMs);
  const [row] = await db
    .insert(rateLimits)
    .values({ bucket: options.bucket, key: keyFor(options.subject), windowStart, hits: 1 })
    .onConflictDoUpdate({
      target: [rateLimits.bucket, rateLimits.key, rateLimits.windowStart],
      set: { hits: sql`${rateLimits.hits} + 1` },
    })
    .returning({ hits: rateLimits.hits });
  return {
    allowed: (row?.hits ?? 1) <= options.limit,
    retryAfter: Math.max(1, Math.ceil((windowStart.getTime() + options.windowMs - now) / 1000)),
  };
}

/** Daily job: counters older than a day have no use. */
export async function deleteOldWindows(db: AppDatabase, now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - 24 * 3_600_000);
  const deleted = await db
    .delete(rateLimits)
    .where(lt(rateLimits.windowStart, cutoff))
    .returning({ key: rateLimits.key });
  return deleted.length;
}
