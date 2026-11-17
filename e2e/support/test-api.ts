/**
 * The real Monvora API on an in-memory Postgres (PGlite) with the real
 * migrations and row-level security, for end-to-end tests. Tokens are signed
 * with a key generated at startup; the browser tests sign with the same key.
 * Test-only: never deployed.
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import express from 'express';
import { createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';
import { createJwtVerifier } from '../../apps/api/src/auth/verify-token.js';
import { createApp } from '../../apps/api/src/create-app.js';
import { consoleLogger } from '../../apps/api/src/http/logger.js';
import { createFakeRateProvider } from '../../apps/api/test/fake-rates.js';
import { createTestDb } from '../../apps/api/test/helpers.js';
import { E2E } from './constants.js';

const testDb = await createTestDb();
const { publicKey, privateKey } = await generateKeyPair('ES256', { extractable: true });
const publicJwk = { ...(await exportJWK(publicKey)), kid: 'e2e', alg: 'ES256' };
mkdirSync(E2E.tmpDir, { recursive: true });
writeFileSync(
  E2E.keyFile,
  JSON.stringify({ ...(await exportJWK(privateKey)), kid: 'e2e', alg: 'ES256' }),
);

const rates = createFakeRateProvider();
const api = createApp({
  db: testDb.db,
  verifyToken: createJwtVerifier(createLocalJWKSet({ keys: [publicJwk] }), E2E.issuer),
  corsOrigins: [E2E.webOrigin],
  rateProvider: rates,
  logger: consoleLogger,
  // Every test starts its demos from localhost.
  demoPerHour: 10_000,
});

const server = express();
// Test-only: create the Supabase auth user row that profiles reference.
server.post('/__test/users', express.json(), async (req, res) => {
  const id = randomUUID();
  await testDb.client.query(
    'insert into auth.users (id, email, is_anonymous) values ($1, $2, $3)',
    [id, req.body.email ?? null, Boolean(req.body.anonymous)],
  );
  res.json({ id });
});
// Test-only: make the fake ECB source fail, as if Frankfurter were down.
server.post('/__test/rates', express.json(), (req, res) => {
  rates.failing = Boolean(req.body.failing);
  res.json({ failing: rates.failing });
});
server.use(api);
server.listen(E2E.apiPort, () => console.log(`e2e api on ${E2E.apiUrl}`));
