import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/create-app.js';
import { silentLogger } from '../src/http/logger.js';
import { createTestAuth, createTestDb, type TestDb } from './helpers.js';
import { createFakeRateProvider } from './fake-rates.js';

const WEB_ORIGIN = 'https://monvora.example';

let testDb: TestDb;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  testDb = await createTestDb();
  const auth = await createTestAuth();
  app = createApp({
    db: testDb.db,
    verifyToken: auth.verifyToken,
    corsOrigins: [WEB_ORIGIN],
    rateProvider: createFakeRateProvider(),
    logger: silentLogger,
  });
});

afterAll(() => testDb.close());

describe('GET /api/health', () => {
  it('reports ok without touching the database', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { status: 'ok' } });
  });

  it('sets no-store, nosniff and a request id on every response', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-request-id']).toMatch(/.+/);
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('unknown routes', () => {
  it('return a JSON 404 in the standard error envelope', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error).toMatchObject({ code: 'NOT_FOUND' });
    expect(res.body.error.requestId).toBe(res.headers['x-request-id']);
  });
});

describe('CORS', () => {
  it('allows the configured web origin', async () => {
    const res = await request(app)
      .options('/api/me')
      .set('Origin', WEB_ORIGIN)
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'authorization');
    expect(res.headers['access-control-allow-origin']).toBe(WEB_ORIGIN);
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('does not grant other origins', async () => {
    const res = await request(app).get('/api/health').set('Origin', 'https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('access', () => {
  const id = '00000000-0000-4000-8000-000000000000';
  const routes: [method: 'get' | 'post' | 'patch' | 'put' | 'delete', path: string][] = [
    ['get', '/api/me'],
    ['patch', '/api/me'],
    ['get', '/api/accounts'],
    ['get', '/api/categories'],
    ['get', '/api/transactions'],
    ['get', '/api/budgets'],
    ['get', '/api/recurring'],
    ['post', '/api/recurring/run'],
    ['get', '/api/debts'],
    ['get', '/api/goals'],
    ['get', '/api/assets'],
    ['get', '/api/net-worth'],
    ['get', '/api/overview'],
    ['get', '/api/exchange-rates/quote?from=USD&to=IDR'],
    ['get', '/api/analytics'],
    ['get', '/api/calendar'],
    ['get', '/api/reports'],
    ['get', '/api/insights'],
    ['get', '/api/imports'],
    ['post', '/api/imports'],
    ['post', '/api/imports/preview'],
    ['delete', `/api/imports/${id}`],
    ['get', '/api/imports/profiles'],
    ['post', '/api/imports/profiles'],
    ['get', '/api/export/transactions.csv'],
    ['get', '/api/export/data.json'],
    ['post', '/api/demo'],
    ['delete', '/api/demo'],
  ];

  it.each(routes)('%s %s needs a valid token', async (method, path) => {
    const none = await request(app)[method](path).send({});
    expect(none.status).toBe(401);
    expect(none.body.error.code).toBe('UNAUTHENTICATED');
    const forged = await request(app)[method](path).set('Authorization', 'Bearer a.b.c').send({});
    expect(forged.status).toBe(401);
  });

  it('lets the web app read a download’s file name', async () => {
    const res = await request(app).get('/api/health').set('Origin', WEB_ORIGIN);
    expect(res.headers['access-control-expose-headers']).toContain('Content-Disposition');
  });
});
