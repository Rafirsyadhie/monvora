import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type JWTPayload } from 'jose';
import { createJwtVerifier } from '../src/auth/verify-token.js';
import type { AppDatabase } from '../src/db/client.js';
import * as schema from '../src/db/schema/index.js';

const MIGRATIONS = fileURLToPath(new URL('../src/db/migrations', import.meta.url));

/**
 * The parts of Supabase that migrations depend on: the `auth.users` table,
 * the `authenticated`/`anon` roles and `auth.uid()` (same definition as Supabase).
 */
const SUPABASE_STUBS = `
  create schema auth;
  create table auth.users (
    id uuid primary key,
    email text,
    is_anonymous boolean not null default false,
    created_at timestamptz default now()
  );
  create role anon nologin;
  create role authenticated nologin;
  create function auth.uid() returns uuid language sql stable as $$
    select coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
    )::uuid
  $$;
  grant usage on schema auth to authenticated;
`;

export interface TestDb {
  db: AppDatabase;
  client: PGlite;
  /** Inserts a Supabase auth user and returns its id. */
  createAuthUser(
    email?: string,
    options?: { anonymous?: boolean; createdAt?: Date },
  ): Promise<string>;
  close(): Promise<void>;
}

export async function createTestDb(): Promise<TestDb> {
  const client = new PGlite();
  await client.exec(SUPABASE_STUBS);
  const db = drizzle({ client, schema, casing: 'snake_case' });
  await migrate(db, { migrationsFolder: MIGRATIONS });
  return {
    db: db as unknown as AppDatabase,
    client,
    async createAuthUser(email, options = {}) {
      const id = randomUUID();
      await client.query(
        'insert into auth.users (id, email, is_anonymous, created_at) values ($1, $2, $3, $4)',
        [id, email ?? null, options.anonymous ?? false, options.createdAt ?? new Date()],
      );
      return id;
    },
    close: () => client.close(),
  };
}

export const TEST_ISSUER = 'https://test-project.supabase.co/auth/v1';

export interface TestAuth {
  verifyToken: ReturnType<typeof createJwtVerifier>;
  /** Signs a Supabase-shaped access token; override any claim. */
  sign(
    claims: JWTPayload & Record<string, unknown>,
    options?: { expiresIn?: string },
  ): Promise<string>;
  /** Signs with a key the verifier does not trust. */
  signWithForeignKey(claims: JWTPayload & Record<string, unknown>): Promise<string>;
}

export async function createTestAuth(): Promise<TestAuth> {
  const trusted = await generateKeyPair('ES256');
  const foreign = await generateKeyPair('ES256');
  const publicJwk = { ...(await exportJWK(trusted.publicKey)), kid: 'test-key', alg: 'ES256' };
  const verifyToken = createJwtVerifier(createLocalJWKSet({ keys: [publicJwk] }), TEST_ISSUER);

  const build = (claims: JWTPayload & Record<string, unknown>, expiresIn = '1h') =>
    new SignJWT({ role: 'authenticated', aud: 'authenticated', iss: TEST_ISSUER, ...claims })
      .setProtectedHeader({ alg: 'ES256', kid: 'test-key', typ: 'JWT' })
      .setIssuedAt()
      .setExpirationTime(expiresIn);

  return {
    verifyToken,
    sign: (claims, options) => build(claims, options?.expiresIn).sign(trusted.privateKey),
    signWithForeignKey: (claims) => build(claims).sign(foreign.privateKey),
  };
}
