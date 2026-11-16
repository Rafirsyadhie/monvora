import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { CompleteOnboardingInput } from '@monvora/shared';
import { createApp } from '../src/create-app.js';
import { silentLogger } from '../src/http/logger.js';
import { createFakeRateProvider } from './fake-rates.js';
import { createTestAuth, createTestDb, type TestDb } from './helpers.js';

export interface TestUser {
  userId: string;
  email: string;
  token: string;
}

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

/**
 * One API on a fresh in-memory Postgres per test file, plus helpers to mint
 * signed-in users and call endpoints as them.
 */
export async function createTestContext() {
  const testDb: TestDb = await createTestDb();
  const auth = await createTestAuth();
  const rates = createFakeRateProvider();
  const app = createApp({
    db: testDb.db,
    verifyToken: auth.verifyToken,
    corsOrigins: [],
    rateProvider: rates,
    logger: silentLogger,
  });

  async function newUser(): Promise<TestUser> {
    const email = `user-${randomUUID().slice(0, 8)}@example.com`;
    const userId = await testDb.createAuthUser(email);
    return { userId, email, token: await auth.sign({ sub: userId, email }) };
  }

  /** A "Try the demo" session: an anonymous Supabase user. */
  async function newDemoUser(options: { createdAt?: Date } = {}): Promise<TestUser> {
    const userId = await testDb.createAuthUser(undefined, { anonymous: true, ...options });
    return { userId, email: '', token: await auth.sign({ sub: userId, is_anonymous: true }) };
  }

  /** A fresh token for the same user (after moving a fake clock past the old token's expiry). */
  async function reauth(user: TestUser): Promise<TestUser> {
    return { ...user, token: await auth.sign({ sub: user.userId, email: user.email }) };
  }

  function as(user: TestUser) {
    const call = (method: Method, path: string, body?: unknown) => {
      const req = request(app)[method](path).set('Authorization', `Bearer ${user.token}`);
      return body === undefined ? req : req.send(body as object);
    };
    return {
      get: (path: string) => call('get', path),
      post: (path: string, body?: unknown) => call('post', path, body ?? {}),
      patch: (path: string, body?: unknown) => call('patch', path, body ?? {}),
      put: (path: string, body?: unknown) => call('put', path, body ?? {}),
      delete: (path: string) => call('delete', path),
    };
  }

  const defaultOnboarding: CompleteOnboardingInput = {
    displayName: 'Rina Wijaya',
    baseCurrency: 'IDR',
    numberLocale: 'en-ID',
    timezone: 'Asia/Jakarta',
    weekStartsOn: 1,
    financialGoals: ['track_spending'],
    firstAccount: { name: 'BCA Payroll', kind: 'bank', openingBalance: '1000000' },
  };

  /** A user who has finished onboarding (default categories + one account). */
  async function onboardedUser(overrides: Partial<CompleteOnboardingInput> = {}) {
    const user = await newUser();
    const res = await as(user).post('/api/onboarding', { ...defaultOnboarding, ...overrides });
    if (res.status !== 201) {
      throw new Error(`Onboarding failed: ${res.status} ${JSON.stringify(res.body)}`);
    }
    return { user, accountId: res.body.data.accountId as string, api: as(user) };
  }

  return {
    app,
    testDb,
    /** The fake ECB source: steer failures, holidays and rate changes. */
    rates,
    newUser,
    newDemoUser,
    reauth,
    /** Signs tokens like Supabase would (for apps built with other options). */
    verifyToken: auth.verifyToken,
    as,
    onboardedUser,
    defaultOnboarding,
    close: () => testDb.close(),
  };
}

export type TestContext = Awaited<ReturnType<typeof createTestContext>>;
