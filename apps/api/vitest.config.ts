import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const fromRoot = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    // Use workspace package sources directly; no build step needed for tests.
    alias: {
      '@monvora/shared': fromRoot('../../packages/shared/src/index.ts'),
      '@monvora/finance': fromRoot('../../packages/finance/src/index.ts'),
    },
  },
  test: {
    include: ['test/**/*.test.ts', 'src/**/*.test.ts'],
    // PGlite boots a real Postgres in-process; give cold starts room.
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
