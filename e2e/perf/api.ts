/**
 * Server time of the main API endpoints with the demo's data (about 450
 * transactions over six months), against the e2e API: the real API code on
 * PGlite, an in-memory Postgres compiled to WebAssembly. PGlite is slower
 * than Supabase's Postgres, so read the numbers as a ranking that shows which
 * endpoints do the most work, not as production latency.
 *
 * Run with `npm run perf:api` (starts and stops the e2e API itself).
 */
import { execSync, spawn } from 'node:child_process';
import { E2E } from '../support/constants';
import { accessToken, SupabaseMock } from '../support/fixtures';

const RUNS = 10;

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

const api = await startApi();
try {
  const demo = await new SupabaseMock().createDemoAccount();
  const token = await accessToken(demo);
  const get = (path: string) =>
    fetch(`${E2E.apiUrl}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  const first = async (path: string, key: string) =>
    ((await (await get(path)).json()) as { data: Record<string, { id: string }[]> }).data[key]![0]!
      .id;
  const budget = await first('/api/budgets', 'budgets');
  const account = await first('/api/accounts', 'accounts');

  const endpoints = [
    '/api/me',
    '/api/overview?period=month',
    '/api/overview?period=year',
    '/api/transactions',
    '/api/accounts',
    `/api/accounts/${account}`,
    '/api/budgets',
    `/api/budgets/${budget}`,
    '/api/recurring',
    '/api/debts',
    '/api/goals',
    '/api/net-worth',
    '/api/analytics?months=12',
    '/api/insights',
    '/api/calendar',
    '/api/reports?period=month',
    '/api/reports?period=year',
    '/api/export/data.json',
  ];
  const rows: [string, number, number, number][] = [];
  for (const path of endpoints) {
    const res = await get(path); // warm-up, and check it works
    if (!res.ok) throw new Error(`${path} → ${res.status}`);
    const size = (await res.arrayBuffer()).byteLength;
    const times: number[] = [];
    for (let i = 0; i < RUNS; i++) {
      const t = performance.now();
      await (await get(path)).arrayBuffer();
      times.push(performance.now() - t);
    }
    times.sort((a, b) => a - b);
    rows.push([path, times[Math.floor(RUNS / 2)]!, times[RUNS - 1]!, size]);
  }
  for (const [path, median, worst, size] of rows.sort((a, b) => b[1] - a[1])) {
    console.log(
      `${path.padEnd(32)} median ${median.toFixed(0).padStart(4)} ms · slowest ${worst.toFixed(0).padStart(4)} ms · ${(size / 1024).toFixed(1)} kB`,
    );
  }
} finally {
  if (process.platform === 'win32') execSync(`taskkill /pid ${api.pid} /T /F`, { stdio: 'ignore' });
  else api.kill();
}
