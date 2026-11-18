import { E2E } from './support/constants';
import { expect, expectNoHorizontalOverflow, shot, SupabaseMock, test } from './support/fixtures';

test.describe('demo', () => {
  test('opens from the landing page with example data, and leaving deletes it', async ({
    page,
    supabase,
  }) => {
    expect(supabase.anonymousEnabled).toBe(true);
    await page.goto('/');
    await page
      .getByRole('region', { name: 'Clarity for every financial decision.' })
      .getByRole('button', { name: 'Try the demo' })
      .click();
    await expect(page).toHaveURL(/\/app$/);

    const banner = page.getByRole('complementary', { name: 'Demo' });
    await expect(banner).toContainText('You’re in the demo.');
    await expect(banner).toContainText('deleted after 24 hours');
    await expect(page.getByRole('heading', { level: 1, name: 'Hello, Demo' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Accounts' })).toContainText('Main bank');
    await shot(page, 'demo-overview');

    await page.getByRole('link', { name: 'Insights' }).first().click();
    await expect(page.getByText(/^You spent \d+% more in /)).toBeVisible();

    await page.getByRole('link', { name: 'Settings' }).first().click();
    await expect(page.getByLabel('Name')).toHaveValue('Demo');
    await expect(page.getByLabel('Email')).toHaveCount(0);
    await expect(page.getByText('Demo session').first()).toBeAttached();

    await banner.getByRole('button', { name: 'Leave demo' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(
      page.getByRole('navigation', { name: 'Account' }).getByRole('link', { name: 'Sign in' }),
    ).toBeVisible();
    await page.goto('/app');
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test('“Create your account” leaves the demo for sign-up', async ({ page, supabase }) => {
    expect(supabase.anonymousEnabled).toBe(true);
    await page.goto('/');
    await page
      .getByRole('region', { name: 'Start with one account' })
      .getByRole('button', { name: 'Try the demo' })
      .click();
    const banner = page.getByRole('complementary', { name: 'Demo' });
    await banner.getByRole('button', { name: 'Create your account' }).click();
    await expect(page).toHaveURL(/\/sign-up$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('explains when the demo is unavailable and stays signed out', async ({ page, supabase }) => {
    supabase.anonymousEnabled = false;
    await page.goto('/');
    const intro = page.getByRole('region', { name: 'Clarity for every financial decision.' });
    await intro.getByRole('button', { name: 'Try the demo' }).click();
    await expect(intro.getByText('Couldn’t open the demo')).toBeVisible();
    await expect(intro.getByText('The demo isn’t available right now.')).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
    await expect(
      page.getByRole('navigation', { name: 'Account' }).getByRole('link', { name: 'Sign in' }),
    ).toBeVisible();
  });

  test('says what to check when the sign-in service can’t be reached', async ({
    page,
    supabase,
  }) => {
    expect(supabase.anonymousEnabled).toBe(true);
    // As when a network filter or the browser blocks the request.
    await page.route(`${E2E.supabaseUrl}/auth/v1/signup`, (route) => route.abort('failed'));
    await page.goto('/');
    const intro = page.getByRole('region', { name: 'Clarity for every financial decision.' });
    await intro.getByRole('button', { name: 'Try the demo' }).click();
    await expect(intro.getByText('Couldn’t open the demo')).toBeVisible({ timeout: 20_000 });
    await expect(intro.getByText(/^Couldn’t reach Monvora\. Check your connection/)).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });

  test('the banner fits a phone', async ({ browser }) => {
    const context = await browser.newContext({
      baseURL: E2E.webOrigin,
      viewport: { width: 375, height: 812 },
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    const mock = new SupabaseMock();
    await page.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => mock.handle(route));
    await page.goto('/');
    await page.getByRole('button', { name: 'Try the demo' }).first().click();
    await expect(page.getByRole('complementary', { name: 'Demo' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shot(page, 'demo-phone');
    await context.close();
  });
});
