// Builds the web app for performance measurements: production mode, pointed
// at the e2e API and the simulated Supabase (never the real project).
import { execSync } from 'node:child_process';

execSync('npx vite build --outDir dist-perf --emptyOutDir', {
  cwd: 'apps/web',
  stdio: 'inherit',
  env: {
    ...process.env,
    VITE_SUPABASE_URL: 'https://e2e-project.supabase.co',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_e2e_test_only_key',
    VITE_API_URL: 'http://localhost:4999',
  },
});
