import { defineConfig } from '@playwright/test';
import { E2E } from './e2e/support/constants';

/**
 * End-to-end tests: the real web app and the real API (on an in-memory
 * Postgres), with Supabase Auth simulated. Never touches the real project.
 * Uses the installed Microsoft Edge (channel: 'msedge').
 */
export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e/.output/results',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: E2E.webOrigin,
    channel: 'msedge',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: 'npx tsx --conditions=development e2e/support/test-api.ts',
      url: `${E2E.apiUrl}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'ignore',
    },
    {
      command: `npm run dev -w @monvora/web -- --port ${E2E.webPort} --strictPort`,
      url: E2E.webOrigin,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        VITE_SUPABASE_URL: E2E.supabaseUrl,
        VITE_SUPABASE_PUBLISHABLE_KEY: E2E.publishableKey,
        VITE_API_URL: E2E.apiUrl,
      },
    },
  ],
});
