import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { test as base, expect, type Locator, type Page, type Route } from '@playwright/test';
import { SignJWT, importJWK, type JWK } from 'jose';
import type { CompleteOnboardingInput } from '@monvora/shared';
import { E2E } from './constants.js';

export interface Account {
  id: string;
  email: string;
  password: string;
  confirmed: boolean;
  /** A "Try the demo" session (Supabase anonymous sign-in). */
  anonymous?: boolean;
}

let signingKey: CryptoKey | Uint8Array | undefined;
async function key() {
  signingKey ??= await importJWK(JSON.parse(readFileSync(E2E.keyFile, 'utf8')) as JWK, 'ES256');
  return signingKey;
}

export async function accessToken(
  account: Pick<Account, 'id' | 'email' | 'anonymous'>,
): Promise<string> {
  return new SignJWT({
    email: account.email,
    role: 'authenticated',
    session_id: randomUUID(),
    is_anonymous: account.anonymous ?? false,
  })
    .setProtectedHeader({ alg: 'ES256', kid: 'e2e', typ: 'JWT' })
    .setSubject(account.id)
    .setIssuer(E2E.issuer)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(await key());
}

function userJson(account: Account) {
  return {
    id: account.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: account.email,
    email_confirmed_at: account.confirmed ? '2026-11-16T00:00:00Z' : null,
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: {},
    identities: [],
    created_at: '2026-11-16T00:00:00Z',
    updated_at: '2026-11-16T00:00:00Z',
    is_anonymous: account.anonymous ?? false,
  };
}

export async function sessionFor(account: Account) {
  const now = Math.floor(Date.now() / 1000);
  return {
    access_token: await accessToken(account),
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: now + 3600,
    refresh_token: `refresh-${account.id}`,
    user: userJson(account),
  };
}

const cors = {
  'Access-Control-Allow-Origin': E2E.webOrigin,
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
};

async function fulfillJson(route: Route, status: number, body: unknown) {
  await route.fulfill({
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/** Simulated Supabase Auth: real ES256 tokens the e2e API trusts, no email or network. */
export class SupabaseMock {
  readonly accounts = new Map<string, Account>();
  /** Whether the project allows anonymous sign-ins (the demo). */
  anonymousEnabled = true;

  async createAccount({
    confirmed = true,
    email,
  }: { confirmed?: boolean; email?: string } = {}): Promise<Account> {
    const address = email ?? `e2e-${randomUUID().slice(0, 8)}@example.com`;
    const res = await fetch(`${E2E.apiUrl}/__test/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: address }),
    });
    const { id } = (await res.json()) as { id: string };
    const account = { id, email: address, password: E2E.password, confirmed };
    this.accounts.set(address, account);
    return account;
  }

  /** An anonymous ("Try the demo") session, set up with the demo's example data. */
  async createDemoAccount(): Promise<Account> {
    const res = await fetch(`${E2E.apiUrl}/__test/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ anonymous: true }),
    });
    const { id } = (await res.json()) as { id: string };
    const account: Account = { id, email: '', password: '', confirmed: true, anonymous: true };
    this.accounts.set(`anonymous:${id}`, account);
    await apiAs(account, 'POST', '/api/demo');
    return account;
  }

  private byToken(route: Route): Account | undefined {
    const token = route.request().headers()['authorization']?.replace('Bearer ', '') ?? '';
    const sub = JSON.parse(Buffer.from(token.split('.')[1] ?? 'e30', 'base64url').toString()).sub;
    return [...this.accounts.values()].find((a) => a.id === sub);
  }

  async handle(route: Route) {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const url = new URL(req.url());
    const path = url.pathname.replace('/auth/v1', '');
    const body = (req.postDataJSON?.() ?? {}) as Record<string, string>;

    if (path === '/token' && url.searchParams.get('grant_type') === 'password') {
      const account = this.accounts.get(body.email ?? '');
      if (!account || account.password !== body.password) {
        return fulfillJson(route, 400, {
          error_code: 'invalid_credentials',
          msg: 'Invalid login credentials',
        });
      }
      if (!account.confirmed)
        return fulfillJson(route, 400, {
          error_code: 'email_not_confirmed',
          msg: 'Email not confirmed',
        });
      return fulfillJson(route, 200, await sessionFor(account));
    }
    if (path === '/token' && url.searchParams.get('grant_type') === 'refresh_token') {
      const id = String(body.refresh_token ?? '').replace('refresh-', '');
      const account = [...this.accounts.values()].find((a) => a.id === id);
      return account
        ? fulfillJson(route, 200, await sessionFor(account))
        : fulfillJson(route, 400, {
            error_code: 'refresh_token_not_found',
            msg: 'Invalid Refresh Token',
          });
    }
    if (path === '/signup' && !body.email) {
      if (!this.anonymousEnabled) {
        return fulfillJson(route, 422, {
          error_code: 'anonymous_provider_disabled',
          msg: 'Anonymous sign-ins are disabled',
        });
      }
      const res = await fetch(`${E2E.apiUrl}/__test/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ anonymous: true }),
      });
      const { id } = (await res.json()) as { id: string };
      const account: Account = { id, email: '', password: '', confirmed: true, anonymous: true };
      this.accounts.set(`anonymous:${id}`, account);
      return fulfillJson(route, 200, await sessionFor(account));
    }
    if (path === '/signup') {
      const existing = this.accounts.get(body.email ?? '');
      const account =
        existing ?? (await this.createAccount({ email: body.email, confirmed: false }));
      if (!existing) account.password = body.password ?? '';
      return fulfillJson(route, 200, {
        ...userJson(account),
        email_confirmed_at: null,
        confirmation_sent_at: new Date().toISOString(),
      });
    }
    if (path === '/resend' || path === '/recover') return fulfillJson(route, 200, {});
    if (path === '/verify') {
      const [kind, email] = String(body.token_hash ?? '').split(':');
      const account = this.accounts.get(email ?? '');
      if (kind === 'expired' || !account) {
        return fulfillJson(route, 403, {
          error_code: 'otp_expired',
          msg: 'Email link is invalid or has expired',
        });
      }
      account.confirmed = true;
      return fulfillJson(route, 200, await sessionFor(account));
    }
    if (path === '/user') {
      const account = this.byToken(route);
      if (!account) return fulfillJson(route, 401, { error_code: 'bad_jwt', msg: 'invalid JWT' });
      if (req.method() === 'PUT' && body.password) account.password = body.password;
      return fulfillJson(route, 200, userJson(account));
    }
    if (path === '/logout') return route.fulfill({ status: 204, headers: cors });
    return fulfillJson(route, 404, { error_code: 'not_found', msg: `e2e mock: ${path}` });
  }
}

/** Calls the e2e API as an account (for seeding data quickly). */
export async function apiAs<T = unknown>(
  account: Account,
  method: string,
  path: string,
  body?: unknown,
): Promise<T> {
  const res = await fetch(`${E2E.apiUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${await accessToken(account)}`,
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = res.status === 204 ? {} : await res.json();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(json)}`);
  return (json as { data: T }).data;
}

/** Makes the e2e API's fake exchange-rate source fail (true) or work again (false). */
export async function setRatesFailing(failing: boolean) {
  const res = await fetch(`${E2E.apiUrl}/__test/rates`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ failing }),
  });
  if (!res.ok) throw new Error(`Could not switch fake rates: ${res.status}`);
}

export const defaultOnboarding: CompleteOnboardingInput = {
  displayName: 'Rina Wijaya',
  baseCurrency: 'IDR',
  numberLocale: 'en-ID',
  timezone: 'Asia/Jakarta',
  weekStartsOn: 1,
  financialGoals: ['track_spending', 'plan_budget'],
  firstAccount: { name: 'BCA Payroll', kind: 'bank', openingBalance: '1000000' },
};

/** Puts a signed-in session in storage so a test starts inside the app. */
export async function signInDirect(page: Page, account: Account) {
  const session = await sessionFor(account);
  await page.addInitScript(
    (value) => localStorage.setItem('monvora.auth', value),
    JSON.stringify(session),
  );
}

export async function signInWithForm(page: Page, account: Pick<Account, 'email' | 'password'>) {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

/**
 * A list row that opens as a whole, found by its title link (the app's
 * CardLink: the link's name is just the title; the row holds the details).
 */
export function rowOf(scope: Page | Locator, title: string | RegExp) {
  const page = 'page' in scope && typeof scope.page === 'function' ? scope.page() : (scope as Page);
  return scope
    .getByRole('listitem')
    .filter({ has: page.getByRole('link', { name: title, exact: typeof title === 'string' }) });
}

export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow, 'page must not scroll sideways').toBeLessThanOrEqual(0);
}

export async function shot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `e2e/.output/screens/${name}.png`, fullPage: true });
}

interface Fixtures {
  supabase: SupabaseMock;
  consoleErrors: string[];
}

export const test = base.extend<Fixtures>({
  supabase: async ({ page }, use) => {
    const mock = new SupabaseMock();
    await page.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => mock.handle(route));
    await use(mock);
  },
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
      page.on('console', (m) => {
        // Browsers log intentional 4xx responses (wrong password, 401 probes) as errors.
        if (m.type() === 'error' && !/Failed to load resource|net::ERR_/.test(m.text()))
          errors.push(m.text());
      });
      await use(errors);
      expect(errors, 'unexpected console errors').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
