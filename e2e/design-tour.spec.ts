import type { Page } from '@playwright/test';
import {
  apiAs,
  expect,
  expectNoHorizontalOverflow,
  signInDirect,
  test,
  type Account,
} from './support/fixtures';

/**
 * Visual tour for design review: every signed-in page with the demo's example
 * data, desktop light and phone dark, written to e2e/.output/tour/.
 * Not part of the regular suite: run with `TOUR=1 npx playwright test design-tour`.
 */
test.skip(!process.env.TOUR, 'design tour runs on demand (TOUR=1)');

const pages = [
  ['overview', '/app'],
  ['transactions', '/app/transactions'],
  ['recurring', '/app/recurring'],
  ['accounts', '/app/accounts'],
  ['data', '/app/data'],
  ['budgets', '/app/budgets'],
  ['goals', '/app/goals'],
  ['debts', '/app/debts'],
  ['calendar', '/app/calendar'],
  ['analytics', '/app/analytics'],
  ['insights', '/app/insights'],
  ['networth', '/app/net-worth'],
  ['reports', '/app/reports'],
  ['settings', '/app/settings'],
  ['categories', '/app/settings/categories'],
] as const;

const only = process.env.TOUR_PAGES?.split(',');
const modes = (process.env.TOUR_MODES ?? 'desktop-light,phone-dark').split(',');

async function firstDetail(page: Page, list: string, prefix: string) {
  await page.goto(list);
  const link = page.locator(`main a[href^="${prefix}"]`).first();
  await link.waitFor();
  return link.getAttribute('href');
}

for (const mode of modes) {
  test(`tour ${mode}`, async ({ page, supabase }) => {
    test.setTimeout(300_000);
    const [device, theme] = mode.split('-') as ['desktop' | 'phone', 'light' | 'dark'];
    if (device === 'phone') await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.addInitScript((t) => localStorage.setItem('monvora.theme', t), theme);
    const account: Account = await supabase.createDemoAccount();
    // The demo profile saves the theme "system"; follow the emulated scheme.
    await signInDirect(page, account);

    const targets: [string, string][] = pages.filter(([n]) => !only || only.includes(n)) as never;
    if (!only || only.includes('details')) {
      for (const [name, list, prefix] of [
        ['account-detail', '/app/accounts', '/app/accounts/'],
        ['budget-detail', '/app/budgets', '/app/budgets/'],
        ['goal-detail', '/app/goals', '/app/goals/'],
        ['debt-detail', '/app/debts', '/app/debts/'],
        ['recurring-detail', '/app/recurring', '/app/recurring/'],
        ['asset-detail', '/app/net-worth', '/app/net-worth/assets/'],
      ] as const) {
        const href = await firstDetail(page, list, prefix).catch(() => null);
        if (href) targets.push([name, href]);
      }
    }
    for (const [name, path] of targets) {
      await page.goto(path);
      await expect(page.locator('main h1')).toBeVisible();
      await page.waitForLoadState('networkidle');
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: `e2e/.output/tour/${mode}/${name}.png`, fullPage: true });
      // What fits on the first screen, at full resolution.
      await page.screenshot({ path: `e2e/.output/tour/${mode}/${name}-top.png` });
    }
  });
}

/** Worst case: a long account name and a balance in the tens of billions, on a 320 px phone. */
test('tour stress', async ({ page, supabase }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 320, height: 720 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const account = await supabase.createDemoAccount();
  await apiAs(account, 'POST', '/api/accounts', {
    name: 'Tabungan pendidikan anak-anak jangka panjang',
    kind: 'investment',
    openingBalance: '98765432109',
  });
  await signInDirect(page, account);
  for (const [name, path] of [
    ['overview', '/app'],
    ['accounts', '/app/accounts'],
    ['networth', '/app/net-worth'],
    ['transactions', '/app/transactions'],
  ] as const) {
    await page.goto(path);
    await expect(page.locator('main h1')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: `e2e/.output/tour/stress/${name}.png`, fullPage: true });
  }
});
