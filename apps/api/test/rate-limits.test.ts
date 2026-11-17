import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/create-app.js';
import { silentLogger } from '../src/http/logger.js';
import { DEMO_PER_NETWORK_PER_HOUR } from '../src/modules/demo/demo.service.js';
import { deleteOldWindows, hitWindow, networkOf } from '../src/modules/rate-limits/rate-limits.js';
import { createTestContext, type TestContext } from './context.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(() => ctx.close());
beforeEach(() => ctx.testDb.client.exec('delete from app.rate_limits'));

describe('networkOf', () => {
  it('keeps IPv4 addresses and counts IPv6 clients by their /64', () => {
    expect(networkOf('203.0.113.7')).toBe('203.0.113.7');
    expect(networkOf('::ffff:203.0.113.7')).toBe('203.0.113.7');
    expect(networkOf('2001:db8:85a3:12:8a2e:370:7334:1')).toBe('2001:db8:85a3:12::/64');
    expect(networkOf('2001:DB8:0000:0012::1')).toBe('2001:db8:0:12::/64');
    expect(networkOf('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(networkOf('::1')).toBe('0:0:0:0::/64');
  });
});

describe('hitWindow', () => {
  const at = (iso: string) => new Date(iso);
  const hit = (now: Date, subject = '203.0.113.7') =>
    hitWindow(ctx.testDb.db, { bucket: 'test', subject, limit: 2, windowMs: 3_600_000, now });

  it('allows up to the limit in a window, then refuses until the next one', async () => {
    expect(await hit(at('2026-11-17T10:05:00Z'))).toEqual({ allowed: true, retryAfter: 3300 });
    expect((await hit(at('2026-11-17T10:30:00Z'))).allowed).toBe(true);
    expect(await hit(at('2026-11-17T10:59:30Z'))).toEqual({ allowed: false, retryAfter: 30 });
    expect((await hit(at('2026-11-17T10:30:00Z'), '198.51.100.1')).allowed).toBe(true);
    expect((await hit(at('2026-11-17T11:00:00Z'))).allowed).toBe(true);
  });

  it('stores a keyed hash, never the address, and old windows are deleted', async () => {
    await hit(at('2026-11-15T10:00:00Z'));
    await hit(at('2026-11-17T10:00:00Z'));
    const { rows } = await ctx.testDb.client.query<{ key: string }>(
      'select key from app.rate_limits',
    );
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      expect(r.key).toMatch(/^[0-9a-f]{64}$/);
      expect(r.key).not.toContain('203.0.113.7');
    }
    expect(await deleteOldWindows(ctx.testDb.db, at('2026-11-17T12:00:00Z'))).toBe(1);
  });

  it('is out of reach of signed-in users (server-only table)', async () => {
    await hit(at('2026-11-17T10:00:00Z'));
    const { rows } = await ctx.testDb.client.query<{ can: boolean }>(
      "select has_table_privilege('authenticated', 'app.rate_limits', 'select') as can",
    );
    expect(rows[0]!.can).toBe(false);
  });
});

describe('POST /api/demo per network', () => {
  const vercel = process.env.VERCEL;
  beforeEach(() => {
    process.env.VERCEL = '1';
  });
  afterEach(() => {
    if (vercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = vercel;
  });

  const start = async (ip: string) => {
    const demo = await ctx.newDemoUser();
    return request(ctx.app)
      .post('/api/demo')
      .set('Authorization', `Bearer ${demo.token}`)
      .set('X-Real-IP', ip)
      .send({});
  };

  it(`allows ${DEMO_PER_NETWORK_PER_HOUR} new demos an hour from one network`, async () => {
    for (let i = 0; i < DEMO_PER_NETWORK_PER_HOUR; i++) {
      expect((await start('203.0.113.50')).status).toBe(201);
    }
    const refused = await start('203.0.113.50');
    expect(refused.status).toBe(429);
    expect(refused.body.error.code).toBe('RATE_LIMITED');
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
    // Another network is unaffected.
    expect((await start('198.51.100.20')).status).toBe(201);
  }, 60_000);

  it('only trusts X-Real-IP on Vercel', async () => {
    delete process.env.VERCEL;
    for (let i = 0; i < DEMO_PER_NETWORK_PER_HOUR; i++) {
      expect((await start(`203.0.113.${100 + i}`)).status).toBe(201);
    }
    // All from the same socket address, whatever the header says.
    expect((await start('203.0.113.200')).status).toBe(429);
  }, 60_000);
});

describe('per-user request limit', () => {
  it('answers 429 with Retry-After past the per-minute ceiling', async () => {
    const app = createApp({
      db: ctx.testDb.db,
      verifyToken: ctx.verifyToken,
      corsOrigins: [],
      rateProvider: ctx.rates,
      logger: silentLogger,
    });
    const user = await ctx.newUser();
    const get = () => request(app).get('/api/me').set('Authorization', `Bearer ${user.token}`);
    const statuses: number[] = [];
    for (let i = 0; i < 601; i++) statuses.push((await get()).status);
    expect(statuses.slice(0, 600).every((s) => s === 200)).toBe(true);
    const refused = await get();
    expect(refused.status).toBe(429);
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
  }, 120_000);
});
