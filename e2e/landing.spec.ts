import { E2E } from './support/constants';
import {
  apiAs,
  defaultOnboarding,
  expect,
  expectNoHorizontalOverflow,
  shot,
  signInDirect,
  test,
} from './support/fixtures';

test.describe('landing page', () => {
  test('explains Monvora with labelled examples and leads to sign-up and sign-in', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Clarity for every financial decision.' }),
    ).toBeVisible();

    for (const name of [
      'What Monvora keeps track of',
      'Numbers you can check',
      'Your records stay yours',
      'Start with one account',
    ]) {
      await expect(page.getByRole('region', { name })).toBeVisible();
    }

    // Every product view is drawn with example figures, and says so.
    const examples = page.getByRole('figure');
    await expect(examples).toHaveCount(3);
    for (const figure of await examples.all()) {
      await expect(figure).toContainText('Example figures');
    }
    await expect(page.getByRole('meter', { name: 'Groceries budget' })).toBeVisible();

    // The insight example is worded by the app and compares last month.
    const lastMonth = new Date();
    lastMonth.setDate(1);
    lastMonth.setMonth(lastMonth.getMonth() - 1);
    const monthName = lastMonth.toLocaleString('en-GB', { month: 'long', year: 'numeric' });
    await expect(page.getByText(`You spent 18% more in ${monthName}`)).toBeVisible();

    const nav = page.getByRole('navigation', { name: 'Account' });
    await nav.getByRole('link', { name: 'Create account' }).click();
    await expect(page).toHaveURL(/\/sign-up$/);
    await page.getByRole('link', { name: 'Monvora home' }).click();
    await expect(page).toHaveURL(/\/$/);

    await page
      .getByRole('region', { name: 'Start with one account' })
      .getByRole('link', { name: 'Create an account' })
      .click();
    await expect(page).toHaveURL(/\/sign-up$/);
  });

  test('can be used with the keyboard alone', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const order: string[] = [];
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Tab');
      order.push(
        await page.evaluate(
          () =>
            document.activeElement?.getAttribute('aria-label') ??
            document.activeElement?.textContent?.trim() ??
            '',
        ),
      );
    }
    expect(order).toEqual([
      'Monvora home',
      'Sign in',
      'Create account',
      'Try the demo',
      'Create an account',
    ]);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/sign-up$/);
  });

  test('offers the way back in when signed in', async ({ page, supabase }) => {
    const account = await supabase.createAccount();
    await apiAs(account, 'POST', '/api/onboarding', defaultOnboarding);
    await signInDirect(page, account);
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Account' });
    await expect(nav.getByRole('link', { name: 'Open Monvora' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Create an account' })).toHaveCount(0);
    await nav.getByRole('link', { name: 'Open Monvora' }).click();
    await expect(page).toHaveURL(/\/app$/);
  });

  test('fits phones and both themes', async ({ browser }) => {
    for (const colorScheme of ['light', 'dark'] as const) {
      for (const viewport of [
        { width: 375, height: 812 },
        { width: 1280, height: 800 },
      ]) {
        const context = await browser.newContext({
          baseURL: E2E.webOrigin,
          viewport,
          colorScheme,
          hasTouch: viewport.width < 600,
          isMobile: viewport.width < 600,
        });
        const page = await context.newPage();
        await page.goto('/');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
        await expectNoHorizontalOverflow(page);
        if (viewport.width < 600) {
          // Touch targets in the header and the main actions are at least 40px tall.
          for (const link of await page
            .getByRole('link', { name: /account|Sign in/ })
            .or(page.getByRole('button', { name: 'Try the demo' }))
            .all()) {
            const box = await link.boundingBox();
            expect(box!.height).toBeGreaterThanOrEqual(40);
          }
        }
        await shot(page, `landing-${viewport.width < 600 ? 'phone' : 'desktop'}-${colorScheme}`);
        await context.close();
      }
    }
  });
});
