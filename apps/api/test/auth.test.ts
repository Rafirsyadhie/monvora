import { DASHBOARD_WIDGETS } from '@monvora/shared';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { meResponseSchema } from '@monvora/shared';
import { createApp } from '../src/create-app.js';
import { silentLogger } from '../src/http/logger.js';
import { createTestAuth, createTestDb, type TestAuth, type TestDb } from './helpers.js';
import { createFakeRateProvider } from './fake-rates.js';

let testDb: TestDb;
let auth: TestAuth;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  testDb = await createTestDb();
  auth = await createTestAuth();
  app = createApp({
    db: testDb.db,
    verifyToken: auth.verifyToken,
    corsOrigins: [],
    rateProvider: createFakeRateProvider(),
    logger: silentLogger,
  });
});

afterAll(() => testDb.close());

const me = (token?: string) => {
  const req = request(app).get('/api/me');
  return token ? req.set('Authorization', `Bearer ${token}`) : req;
};

describe('authentication on /api/me', () => {
  it('rejects a request without a token', async () => {
    const res = await me();
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('rejects a non-bearer authorization header', async () => {
    const res = await request(app).get('/api/me').set('Authorization', 'Basic dXNlcjpwYXNz');
    expect(res.status).toBe(401);
  });

  it('rejects a malformed token', async () => {
    expect((await me('not.a.jwt')).status).toBe(401);
  });

  it('rejects an expired token', async () => {
    const token = await auth.sign({ sub: randomUUID() }, { expiresIn: '-1m' });
    expect((await me(token)).status).toBe(401);
  });

  it('rejects a token signed by an untrusted key', async () => {
    const token = await auth.signWithForeignKey({ sub: randomUUID() });
    expect((await me(token)).status).toBe(401);
  });

  it('rejects a token from another issuer', async () => {
    const token = await auth.sign({ sub: randomUUID(), iss: 'https://other.supabase.co/auth/v1' });
    expect((await me(token)).status).toBe(401);
  });

  it('rejects a token for another audience', async () => {
    const token = await auth.sign({ sub: randomUUID(), aud: 'anon' });
    expect((await me(token)).status).toBe(401);
  });

  it('rejects the anon role even with a valid signature', async () => {
    const token = await auth.sign({ sub: randomUUID(), role: 'anon' });
    expect((await me(token)).status).toBe(401);
  });

  it('rejects a subject that is not a user id', async () => {
    const token = await auth.sign({ sub: 'admin' });
    expect((await me(token)).status).toBe(401);
  });
});

describe('GET /api/me', () => {
  it('creates a profile with Monvora defaults on first request', async () => {
    const userId = await testDb.createAuthUser('first@example.com');
    const res = await me(await auth.sign({ sub: userId, email: 'first@example.com' }));

    expect(res.status).toBe(200);
    const body = meResponseSchema.parse(res.body.data);
    expect(body.profile).toMatchObject({
      id: userId,
      baseCurrency: 'IDR',
      numberLocale: 'en-ID',
      timezone: 'Asia/Jakarta',
      weekStartsOn: 1,
      isDemo: false,
      onboardingCompletedAt: null,
    });
    expect(body.preferences).toEqual({
      theme: 'system',
      budgetAlertThreshold: 80,
      financialGoals: [],
      dashboard: { order: [...DASHBOARD_WIDGETS], hidden: [] },
    });
  });

  it('is idempotent, including concurrent first requests', async () => {
    const userId = await testDb.createAuthUser();
    const token = await auth.sign({ sub: userId });
    const results = await Promise.all([me(token), me(token), me(token)]);
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);

    const { rows } = await testDb.client.query<{ count: number }>(
      'select count(*)::int as count from app.user_profiles where id = $1',
      [userId],
    );
    expect(rows[0]?.count).toBe(1);
  });

  it('marks anonymous sessions as demo workspaces', async () => {
    const userId = await testDb.createAuthUser();
    const res = await me(await auth.sign({ sub: userId, is_anonymous: true }));
    expect(res.status).toBe(200);
    expect(res.body.data.profile.isDemo).toBe(true);
  });
});
