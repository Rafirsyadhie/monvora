/**
 * Runs the access-control audit against the database in DATABASE_URL, inside
 * a read-only transaction (nothing can change). Prints each check; exits 1
 * if any fails. Run from a developer machine: npm run db:audit
 */
import { existsSync } from 'node:fs';
import postgres from 'postgres';
import { auditAccess } from './audit.js';

if (existsSync('.env')) process.loadEnvFile('.env');
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set. See apps/api/.env.example.');
  process.exit(1);
}

const sql = postgres(url, { prepare: false, max: 1, connect_timeout: 15, onnotice: () => {} });
let failed = false;
try {
  await sql.begin('read only', async (tx) => {
    const checks = await auditAccess(
      (text) => tx.unsafe(text) as Promise<Record<string, unknown>[]>,
    );
    for (const c of checks) {
      console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}: ${c.detail}`);
      failed ||= !c.ok;
    }
  });
} finally {
  await sql.end();
}
process.exit(failed ? 1 : 0);
