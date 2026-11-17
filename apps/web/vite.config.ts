import { fileURLToPath } from 'node:url';
import optimizeLocales from '@react-aria/optimize-locales-plugin';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const fromHere = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // The interface is English: keep React Aria's own strings (screen reader
    // announcements, date segment names) for en-US only. Other locales fall
    // back to en-US. About 40 kB less on every page with a date or select.
    optimizeLocales.vite({ locales: ['en-US'] }),
  ],
  resolve: {
    alias: {
      '@': fromHere('./src'),
      // Compile workspace sources directly; no package build needed for the web app.
      '@monvora/shared': fromHere('../../packages/shared/src/index.ts'),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    // Fonts are always served as files: the Content-Security-Policy allows
    // fonts from this domain only (no data: URLs).
    assetsInlineLimit: (filePath) => (/\.(woff2?|ttf|otf)$/.test(filePath) ? false : undefined),
  },
});
