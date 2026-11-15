/**
 * Vercel Functions entry point: Vercel detects this default-exported Express
 * app and serves it as a single function. No `listen()` here.
 */
import { createSupabaseTokenVerifier } from './auth/verify-token.js';
import { loadEnv } from './config/env.js';
import { createApp } from './create-app.js';
import { getDb } from './db/client.js';

const env = loadEnv();

const app = createApp({
  db: getDb(env.DATABASE_URL),
  verifyToken: createSupabaseTokenVerifier(env.SUPABASE_URL),
  corsOrigins: env.CORS_ORIGINS,
});

export default app;
