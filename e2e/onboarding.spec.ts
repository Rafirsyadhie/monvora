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

test('onboarding: three steps, validation, then the app', async ({ page, supabase }) => {
  const account = await supabase.createAccount();
  await signInDirect(page, account);
  await page.goto('/app');
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByText('Step 1 of 3')).toBeVisible();
  await shot(page, 'onboarding-step1-light');

  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByLabel('Your name')).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('Your name').fill('Rina Wijaya');
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByText('Step 2 of 3')).toBeVisible();
  await page.getByText('Plan a monthly budget').click();
  await page.getByText('Pay off debt').click();
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByText('Step 3 of 3')).toBeVisible();
  await page.getByRole('button', { name: 'Finish setup' }).click();
  await expect(page.getByLabel('Account name')).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('Account name').fill('BCA Payroll');

  const amount = page.getByLabel('Current balance');
  await amount.fill('1.5');
  await amount.blur();
  await expect(page.getByText(/Check the separators/)).toBeVisible();
  await amount.fill('1.500.000');
  await expect(page.getByText('= Rp 1.500.000')).toBeVisible();

  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('checkbox', { name: 'Pay off debt' })).toBeChecked();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByLabel('Account name')).toHaveValue('BCA Payroll');

  await page.getByRole('button', { name: 'Finish setup' }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole('heading', { name: 'Hello, Rina Wijaya' })).toBeVisible();
  await expect(page.getByText(/You’re all set/)).toBeVisible();

  const me = await apiAs<{ preferences: { financialGoals: string[] } }>(account, 'GET', '/api/me');
  expect(me.preferences.financialGoals.sort()).toEqual(['pay_off_debt', 'plan_budget']);

  await page.goto('/onboarding');
  await expect(page).toHaveURL(/\/app$/);
});

test('onboarding records money owed on a credit card as a negative balance', async ({
  page,
  supabase,
}) => {
  const account = await supabase.createAccount();
  await signInDirect(page, account);
  await page.goto('/onboarding');
  await page.getByLabel('Your name').fill('Budi');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Account name').fill('BNI Credit Card');
  await page.getByRole('button', { name: /Type/ }).click();
  await page.getByRole('option', { name: 'Credit card' }).click();
  await page.getByLabel('Amount owed').fill('2.750.000');
  await page.getByRole('button', { name: 'Finish setup' }).click();
  await expect(page).toHaveURL(/\/app$/);
  const { accounts } = await apiAs<{
    accounts: { name: string; balance: string; class: string }[];
  }>(account, 'GET', '/api/accounts');
  expect(accounts).toEqual([
    expect.objectContaining({
      name: 'BNI Credit Card',
      class: 'liability',
      balance: '-2750000.0000',
    }),
  ]);
});

test('settings: saves preferences, locks base currency, theme follows the account', async ({
  page,
  supabase,
}) => {
  const account = await supabase.createAccount();
  await apiAs(account, 'POST', '/api/onboarding', defaultOnboarding);
  await signInDirect(page, account);
  await page.goto('/app/settings');

  await expect(page.getByRole('button', { name: /Base currency/ })).toBeDisabled();
  await expect(page.getByText(/Fixed once you have accounts/)).toBeVisible();

  await page.getByLabel('Name').fill('Rina W.');
  await page.getByRole('button', { name: 'Save' }).first().click();
  await expect(page.getByText('Saved.').first()).toBeVisible();

  await page.getByText('Comma for thousands').click();
  await page.getByRole('button', { name: 'Save' }).nth(1).click();
  await expect(page.getByText('Saved.').nth(0)).toBeVisible();

  await page.getByRole('radio', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect
    .poll(
      async () =>
        (await apiAs<{ preferences: { theme: string } }>(account, 'GET', '/api/me')).preferences
          .theme,
    )
    .toBe('dark');
  await shot(page, 'settings-desktop-dark');

  await page.goto('/app');
  await expect(page.getByRole('heading', { name: 'Hello, Rina W.' })).toBeVisible();
  // en-US grouping with the Rupiah symbol, on real figures.
  await expect(page.getByRole('region', { name: 'Net worth' })).toContainText('Rp 1,000,000');
});

test('mobile: drawer navigation and no sideways scrolling', async ({ browser, supabase }) => {
  const account = await supabase.createAccount();
  await apiAs(account, 'POST', '/api/onboarding', defaultOnboarding);
  const context = await browser.newContext({
    baseURL: E2E.webOrigin,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => supabase.handle(route));
  await signInDirect(page, account);
  await page.goto('/app');
  await expectNoHorizontalOverflow(page);
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('dialog', { name: 'Menu' }).getByRole('link', { name: 'Settings' }).click();
  await expect(page).toHaveURL(/\/app\/settings$/);
  await expect(page.getByRole('dialog', { name: 'Menu' })).toBeHidden();
  await expectNoHorizontalOverflow(page);
  await shot(page, 'settings-mobile-light');
  await context.close();
});
