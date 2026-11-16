/**
 * Assembles the deployment in Vercel's Build Output API (v3) layout:
 *
 *   .vercel/output/static/              the web app (apps/web/dist, built by Vite)
 *   .vercel/output/functions/api.func/  the whole Express API bundled into one file
 *   .vercel/output/config.json          routing and security headers
 *
 * One Vercel project serves both, so the browser calls the API on the same
 * domain (/api/...). Bundling here means Vercel never has to resolve our
 * workspace packages or compile TypeScript itself.
 *
 * Run through `npm run vercel-build` (Vercel's build command).
 */
import { cpSync, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, '.vercel', 'output');
const webDist = join(root, 'apps', 'web', 'dist');

/** Vercel region next to the Supabase database (Singapore). */
const FUNCTION_REGION = 'sin1';

function fail(message) {
  console.error(`\n✖ build-vercel: ${message}\n`);
  process.exit(1);
}

// ---- Preconditions -------------------------------------------------------
const supabaseUrl = (process.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '');
if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(supabaseUrl)) {
  fail('VITE_SUPABASE_URL must be set to https://<project-ref>.supabase.co');
}
if (process.env.VITE_API_URL) {
  fail(
    'VITE_API_URL must be empty for Vercel builds: the API is served on the same domain at /api.',
  );
}
if (!existsSync(join(webDist, 'index.html'))) {
  fail('apps/web/dist is missing. Run the web build first.');
}

rmSync(out, { recursive: true, force: true });

// ---- 1. Static web app ---------------------------------------------------
cpSync(webDist, join(out, 'static'), { recursive: true });

// ---- 2. API function -----------------------------------------------------
const funcDir = join(out, 'functions', 'api.func');
mkdirSync(funcDir, { recursive: true });

await build({
  entryPoints: [join(root, 'apps', 'api', 'src', 'app.ts')],
  outfile: join(funcDir, 'index.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  // Compile workspace packages from source, like the dev server does.
  alias: {
    '@monvora/shared': join(root, 'packages', 'shared', 'src', 'index.ts'),
    '@monvora/finance': join(root, 'packages', 'finance', 'src', 'index.ts'),
  },
  // Bundled CommonJS dependencies (Express and friends) call require() for
  // Node built-ins; an ES module has no require unless we create one.
  banner: {
    js: "import { createRequire as __monvoraCreateRequire } from 'node:module'; const require = __monvoraCreateRequire(import.meta.url);",
  },
  legalComments: 'none',
  logLevel: 'warning',
});

writeFileSync(
  join(funcDir, '.vc-config.json'),
  JSON.stringify(
    {
      runtime: 'nodejs22.x',
      handler: 'index.mjs',
      launcherType: 'Nodejs',
      shouldAddHelpers: false,
      supportsResponseStreaming: true,
      regions: [FUNCTION_REGION],
      maxDuration: 30,
    },
    null,
    2,
  ),
);

// ---- 3. Routing and security headers -------------------------------------
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  `connect-src 'self' ${supabaseUrl}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  'upgrade-insecure-requests',
].join('; ');

const securityHeaders = {
  'Content-Security-Policy': contentSecurityPolicy,
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

const config = {
  version: 3,
  routes: [
    // Hashed build assets never change.
    {
      src: '^/assets/(.*)$',
      headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
      continue: true,
    },
    { src: '^/(.*)$', headers: securityHeaders, continue: true },
    // Real files and the /api function first…
    { handle: 'filesystem' },
    // …then every /api/* path goes to the Express app, which routes it.
    { src: '^/api/(.*)$', dest: '/api' },
    // Unknown asset paths are real 404s, not the app shell.
    { src: '^/assets/(.*)$', status: 404 },
    // Everything else is a client-side route.
    { src: '^/(.*)$', dest: '/index.html' },
  ],
  // Daily job: recurring transactions, rate cache, missing conversions.
  // 17:00 UTC is just after midnight in Jakarta (Hobby runs it within that hour).
  // Vercel sends CRON_SECRET as a bearer token; without it the job is disabled.
  crons: [{ path: '/api/cron/daily', schedule: '0 17 * * *' }],
};
writeFileSync(join(out, 'config.json'), JSON.stringify(config, null, 2));

const kb = (file) => `${Math.round(statSync(file).size / 1024)} KB`;
console.log('✓ build-vercel: .vercel/output assembled');
console.log(`  static   ${webDist} → static/`);
console.log(
  `  function api.func/index.mjs (${kb(join(funcDir, 'index.mjs'))}), region ${FUNCTION_REGION}`,
);
console.log(`  csp      connect-src 'self' ${supabaseUrl}`);
