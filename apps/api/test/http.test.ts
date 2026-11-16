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
