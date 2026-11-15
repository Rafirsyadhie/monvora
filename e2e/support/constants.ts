import { fileURLToPath } from 'node:url';

const tmpDir = fileURLToPath(new URL('../.tmp/', import.meta.url));

/** Fixed endpoints of the end-to-end environment (never the real Supabase project). */
export const E2E = {
  apiPort: 4999,
  apiUrl: 'http://localhost:4999',
  webPort: 5174,
  webOrigin: 'http://localhost:5174',
  supabaseUrl: 'https://e2e-project.supabase.co',
  issuer: 'https://e2e-project.supabase.co/auth/v1',
  publishableKey: 'sb_publishable_e2e_test_only_key',
  tmpDir,
  keyFile: `${tmpDir}signing-key.json`,
  password: 'monvora2026',
} as const;
