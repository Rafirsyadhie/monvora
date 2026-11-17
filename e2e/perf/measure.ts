/**
 * Measures how fast the production build loads, on a throttled connection
 * (Lighthouse's mobile profile: 150 ms round trips, 1.6 Mbps down, CPU 4×
 * slower), against the e2e API with the demo's data. Not part of the test
 * suite; run with `npm run perf` after `npm run perf:build`.
 *
 * The build is served gzip-compressed with the same cache rules as Vercel
 * (hashed assets cached, the page revalidated), so sizes and timings are
 * close to what a phone gets, minus real-world variance.
 */
import { execSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium, type Page } from '@playwright/test';
import { E2E } from '../support/constants';
import { sessionFor, SupabaseMock } from '../support/fixtures';

const DIST = resolve(process.argv[2] ?? 'apps/web/dist-perf');
const RUNS = Number(process.env.RUNS ?? 3);
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

const gzipped = new Map<string, Buffer>();
function serve() {
  return createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    let file = join(DIST, decodeURIComponent(url.pathname));
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html');
    const type = TYPES[extname(file)] ?? 'application/octet-stream';
    let body: Buffer = readFileSync(file);
    const headers: Record<string, string> = {
      'Content-Type': type,
      'Cache-Control': file.includes('/assets/')
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=0, must-revalidate',
    };
    if (type !== 'font/woff2' && /gzip/.test(String(req.headers['accept-encoding']))) {
      if (!gzipped.has(file)) gzipped.set(file, gzipSync(body, { level: 9 }));
      body = gzipped.get(file)!;
      headers['Content-Encoding'] = 'gzip';
    }
    res.writeHead(200, headers).end(body);
  }).listen(E2E.webPort);
}

interface Result {
  fcp: number;
  lcp: number;
  ready: number;
  jsKb: number;
  cssKb: number;
  requests: number;
}

async function measure(
  path: string,
  ready: (page: Page) => Promise<void>,
  session?: unknown,
): Promise<Result> {
  const browser = await chromium.launch({ channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 412, height: 823 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  const mock = new SupabaseMock();
  await page.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => mock.handle(route));
  if (session) {
    await page.addInitScript(
      (value) => localStorage.setItem('monvora.auth', value),
      JSON.stringify(session),
    );
  }
  await page.addInitScript(() => {
    const w = window as unknown as { __lcp: number };
    w.__lcp = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) w.__lcp = e.startTime;
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const bytes = { js: 0, css: 0, requests: 0 };
  const types = new Map<string, string>();
  const timeline = new Map<string, { url: string; start: number; end?: number }>();
  cdp.on('Network.requestWillBeSent', (e) =>
    timeline.set(e.requestId, { url: e.request.url, start: e.timestamp }),
  );
  cdp.on('Network.responseReceived', (e) => types.set(e.requestId, e.response.mimeType));
  cdp.on('Network.loadingFinished', (e) => {
    bytes.requests += 1;
    const t = timeline.get(e.requestId);
    if (t) t.end = e.timestamp;
    const type = types.get(e.requestId) ?? '';
    if (type.includes('javascript')) bytes.js += e.encodedDataLength;
    if (type.includes('css')) bytes.css += e.encodedDataLength;
  });

  const started = Date.now();
  await page.goto(`${E2E.webOrigin}${path}`);
  await ready(page);
  const readyMs = Date.now() - started;
  await page.waitForTimeout(500);
  const paint = await page.evaluate(() => ({
    fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0,
    lcp: (window as unknown as { __lcp: number }).__lcp,
  }));
  await browser.close();
  if (process.env.WATERFALL === path) {
    const first = Math.min(...[...timeline.values()].map((t) => t.start));
    for (const t of [...timeline.values()].sort((a, b) => a.start - b.start)) {
      const name = t.url.replace(/^https?:\/\/[^/]+/, '').replace(/-[A-Za-z0-9_-]{8}\.js$/, '.js');
      console.log(
        `  ${String(Math.round((t.start - first) * 1000)).padStart(5)} → ${String(Math.round(((t.end ?? t.start) - first) * 1000)).padStart(5)} ms  ${name.slice(0, 70)}`,
      );
    }
  }
  return {
    fcp: Math.round(paint.fcp),
    lcp: Math.round(paint.lcp),
    ready: readyMs,
    jsKb: Math.round(bytes.js / 1024),
    cssKb: Math.round(bytes.css / 1024),
    requests: bytes.requests,
  };
}

const median = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

async function scenario(
  name: string,
  path: string,
  ready: (page: Page) => Promise<void>,
  session?: unknown,
) {
  const runs: Result[] = [];
  for (let i = 0; i < RUNS; i++) runs.push(await measure(path, ready, session));
  const pick = (k: keyof Result) => median(runs.map((r) => r[k]));
  console.log(
    `${name.padEnd(22)} FCP ${pick('fcp')} ms · LCP ${pick('lcp')} ms · ready ${pick('ready')} ms · JS ${pick('jsKb')} kB · CSS ${pick('cssKb')} kB · ${pick('requests')} requests`,
  );
}

/** The e2e API (real API, in-memory Postgres) for the signed-in pages. */
async function startApi() {
  const api = spawn('npx tsx --conditions=development e2e/support/test-api.ts', {
    shell: true,
    stdio: 'ignore',
  });
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(`${E2E.apiUrl}/api/health`)).ok) return api;
    } catch {
      // Not up yet.
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('The e2e API did not start');
}

function stop(child: ReturnType<typeof spawn>) {
  if (process.platform === 'win32')
    execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: 'ignore' });
  else child.kill();
}

const api = await startApi();
const server = serve();
try {
  const visitor = new SupabaseMock();
  const demo = await visitor.createDemoAccount();
  const session = await sessionFor(demo);
  await scenario('Landing (/)', '/', async (page) => {
    await page.getByRole('heading', { level: 1 }).waitFor();
  });
  await scenario('Sign in', '/sign-in', async (page) => {
    await page.getByLabel('Email').waitFor();
  });
  await scenario(
    'Overview (signed in)',
    '/app',
    async (page) => {
      await page.getByRole('region', { name: 'Accounts' }).getByText('Main bank').waitFor();
    },
    session,
  );
  await scenario(
    'Transactions',
    '/app/transactions',
    async (page) => {
      await page.getByRole('list', { name: 'Transactions' }).waitFor();
    },
    session,
  );
} finally {
  server.close();
  stop(api);
}
