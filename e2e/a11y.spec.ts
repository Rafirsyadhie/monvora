import { mkdirSync, writeFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { E2E } from './support/constants';
import { apiAs, expect, sessionFor, SupabaseMock, test, type Account } from './support/fixtures';

/*
 * Automated accessibility checks (axe-core, WCAG 2.2 A and AA) on every page,
 * in both themes, on desktop and on a phone, with the demo's data so pages
 * show real content rather than empty states. Axe finds about a third of
 * real-world issues; keyboard checks live in the feature specs.
 */

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const PUBLIC_PAGES = ['/', '/sign-in', '/sign-up', '/forgot-password', '/no-such-page'];

async function appPages(account: Account) {
  const first = <T extends { id: string }>(list: T[]) => list[0]!.id;
  const accounts = await apiAs<{ accounts: { id: string }[] }>(account, 'GET', '/api/accounts');
  const budgets = await apiAs<{ budgets: { id: string }[] }>(account, 'GET', '/api/budgets');
  const goals = await apiAs<{ goals: { id: string }[] }>(account, 'GET', '/api/goals');
  const debts = await apiAs<{ debts: { accountId: string }[] }>(account, 'GET', '/api/debts');
  const rules = await apiAs<{ rules: { id: string }[] }>(account, 'GET', '/api/recurring');
  const assets = await apiAs<{ id: string }[]>(account, 'GET', '/api/assets');
  return [
    '/app',
    '/app/transactions',
    '/app/recurring',
    `/app/recurring/${first(rules.rules)}`,
    '/app/accounts',
    `/app/accounts/${first(accounts.accounts)}`,
    '/app/data',
    '/app/budgets',
    `/app/budgets/${first(budgets.budgets)}`,
    '/app/goals',
    `/app/goals/${first(goals.goals)}`,
    '/app/debts',
    `/app/debts/${debts.debts[0]!.accountId}`,
    '/app/calendar',
    '/app/analytics',
    '/app/insights',
    '/app/net-worth',
    `/app/net-worth/assets/${first(assets)}`,
    '/app/reports',
    '/app/settings',
    '/app/settings/categories',
  ];
}

interface Finding {
  page: string;
  rule: string;
  impact: string | null | undefined;
  help: string;
  targets: string[];
}

async function audit(page: Page, path: string, findings: Finding[]) {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  for (const v of results.violations) {
    // Calendar days: the visible label is the day number, which the name
    // ("17 November 2026, today, …") contains (WCAG 2.5.3 is met). The amounts
    // and markers in the cell are content that the name summarises; axe's
    // experimental rule compares all of it and over-reports.
    if (v.id === 'label-content-name-mismatch') {
      v.nodes = v.nodes.filter((n) => !n.html.includes('data-calendar-day'));
      if (!v.nodes.length) continue;
    }
    findings.push({
      page: path,
      rule: v.id,
      impact: v.impact,
      help: v.help,
      targets: v.nodes.slice(0, 5).map((n) => n.target.join(' ')),
    });
  }
}

/** Waits until the page has drawn its content (no loading placeholders left). */
async function settle(page: Page) {
  await expect(page.locator('h1').first()).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  // Entrance motion fades content in; check contrast once it has arrived.
  // Finite animations only (skeleton pulses and spinners loop forever), and
  // bounded: every entrance is under a second, and a promise for an animation
  // replaced mid-flight may never settle.
  await page.evaluate(() =>
    Promise.race([
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => undefined)),
      ),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]),
  );
}

for (const colorScheme of ['light', 'dark'] as const) {
  for (const [device, viewport] of [
    ['desktop', { width: 1440, height: 900 }],
    ['phone', { width: 375, height: 812 }],
  ] as const) {
    test(`axe: every page, ${colorScheme}, ${device}`, async ({ browser }) => {
      test.setTimeout(240_000);
      const context = await browser.newContext({
        baseURL: E2E.webOrigin,
        viewport,
        colorScheme,
        isMobile: device === 'phone',
        hasTouch: device === 'phone',
      });
      const page = await context.newPage();
      const mock = new SupabaseMock();
      await page.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => mock.handle(route));
      const findings: Finding[] = [];

      for (const path of PUBLIC_PAGES) {
        await page.goto(path);
        await settle(page);
        await audit(page, path, findings);
      }

      const demo = await mock.createDemoAccount();
      const session = await sessionFor(demo);
      await page.addInitScript(
        (value) => localStorage.setItem('monvora.auth', value),
        JSON.stringify(session),
      );
      for (const path of await appPages(demo)) {
        await page.goto(path);
        await settle(page);
        await audit(page, path, findings);
      }

      // Dialogs and menus: the new-transaction form and, on phones, the menu drawer.
      await page.goto('/app/transactions');
      await settle(page);
      await page.getByRole('button', { name: 'New transaction' }).first().click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await audit(page, '/app/transactions (new transaction dialog)', findings);
      await page.keyboard.press('Escape');
      if (device === 'phone') {
        await page.getByRole('button', { name: 'Open menu' }).click();
        await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible();
        await audit(page, '/app/transactions (menu)', findings);
      }

      mkdirSync('e2e/.output', { recursive: true });
      writeFileSync(
        `e2e/.output/a11y-${colorScheme}-${device}.json`,
        JSON.stringify(findings, null, 2),
      );
      await context.close();
      expect(
        findings.map((f) => `${f.page}: ${f.rule} (${f.impact}) ${f.targets.join(' | ')}`),
      ).toEqual([]);
    });
  }
}

test.describe('keyboard and structure', () => {
  test('pages have their own titles, and a skip link leads past the sidebar', async ({
    page,
    supabase,
  }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('Monvora: clarity for every financial decision');
    await page.goto('/sign-in');
    await expect(page).toHaveTitle('Sign in to Monvora');

    const demo = await supabase.createDemoAccount();
    await page.addInitScript(
      (value) => localStorage.setItem('monvora.auth', value),
      JSON.stringify(await sessionFor(demo)),
    );
    await page.goto('/app/budgets');
    await expect(page).toHaveTitle('Budgets · Monvora');

    // Navigation already puts focus on the page heading; the skip link is for
    // keyboard users who start from the top or come back from the sidebar.
    await expect(page.getByRole('heading', { level: 1, name: 'Budgets' })).toBeFocused();
    // Shift+Tab walks back through the sidebar to the skip link, the first stop.
    const skip = page.getByRole('link', { name: 'Skip to content' });
    for (let i = 0; i < 40 && !(await skip.evaluate((el) => el === document.activeElement)); i++) {
      await page.keyboard.press('Shift+Tab');
    }
    await expect(skip).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(skip).not.toBeFocused();
    await page.keyboard.press('Tab');
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.screenshot({ path: 'e2e/.output/screens/a11y-skip-link.png' });
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: 'Budgets' })).toBeFocused();

    // A budget row opens from its name with the keyboard; the name is the link.
    const groceries = page.getByRole('link', { name: 'Groceries', exact: true });
    for (
      let i = 0;
      i < 30 && !(await groceries.evaluate((el) => el === document.activeElement));
      i++
    ) {
      await page.keyboard.press('Tab');
    }
    await expect(groceries).toBeFocused();
    await page.screenshot({ path: 'e2e/.output/screens/a11y-card-focus.png' });
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/app\/budgets\/[0-9a-f-]{36}$/);
    await expect(page).toHaveTitle('Groceries · Monvora');
    await page.goto('/app/no-such-page');
    await expect(page).toHaveTitle('Page not found · Monvora');
  });

  test('every page reflows at 320 px without scrolling sideways', async ({ browser }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({
      baseURL: E2E.webOrigin,
      viewport: { width: 320, height: 640 },
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    const mock = new SupabaseMock();
    await page.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => mock.handle(route));
    const wide: string[] = [];
    const check = async (path: string) => {
      await page.goto(path);
      await settle(page);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      if (overflow > 0) wide.push(`${path}: ${overflow}px`);
    };
    for (const path of PUBLIC_PAGES) await check(path);
    const demo = await mock.createDemoAccount();
    await page.addInitScript(
      (value) => localStorage.setItem('monvora.auth', value),
      JSON.stringify(await sessionFor(demo)),
    );
    for (const path of await appPages(demo)) await check(path);
    await context.close();
    expect(wide).toEqual([]);
  });
});
