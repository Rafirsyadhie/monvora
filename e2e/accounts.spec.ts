import type { AccountDto } from '@monvora/shared';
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

test('accounts: add, validate, owe, edit, archive with undo, delete', async ({
  page,
  supabase,
}) => {
  const account = await supabase.createAccount();
  await apiAs(account, 'POST', '/api/onboarding', defaultOnboarding);
  await signInDirect(page, account);
  await page.goto('/app/accounts');
  await expect(page.getByRole('heading', { name: 'Accounts', exact: true })).toBeVisible();
  const summary = page.locator('dl').first();
  await expect(summary.getByText(/Rp\s1\.000\.000/).first()).toBeVisible();

  // Duplicate name is caught by the server and shown on the field.
  await page.getByRole('button', { name: 'New account' }).click();
  const dialog = page.getByRole('dialog', { name: 'New account' });
  await dialog.getByLabel('Name').fill('bca payroll');
  await dialog.getByRole('button', { name: 'Add account' }).click();
  await expect(dialog.getByText('You already have an account with this name.')).toBeVisible();
  await dialog.getByLabel('Name').fill('GoPay');
  await dialog.getByRole('button', { name: /Type$/ }).click();
  await page.getByRole('option', { name: 'E-wallet' }).click();
  await dialog.getByLabel('Opening balance').fill('250.000');
  await expect(dialog.getByText('= Rp 250.000')).toBeVisible();
  await dialog.getByRole('button', { name: 'Add account' }).click();
  await expect(page.getByText('GoPay added.')).toBeVisible();
  await expect(dialog).toBeHidden();

  // A credit card: money owed is entered as a positive amount.
  await page.getByRole('button', { name: 'New account' }).click();
  await dialog.getByLabel('Name').fill('BNI Credit Card');
  await dialog.getByRole('button', { name: /Type$/ }).click();
  await page.getByRole('option', { name: 'Credit card' }).click();
  await dialog.getByLabel('Amount owed').fill('2.750.000');
  await dialog.getByRole('button', { name: 'Add account' }).click();
  await expect(page.getByText('BNI Credit Card added.')).toBeVisible();

  const credit = page.getByRole('region', { name: 'Credit & loans' });
  await expect(credit.getByText('BNI Credit Card')).toBeVisible();
  await expect(credit.getByText('owed')).toBeVisible();
  await expect(summary).toContainText('1.250.000');
  await expect(summary).toContainText('−Rp 2.750.000');
  const net = summary
    .locator('div')
    .filter({ has: page.locator('dt', { hasText: /^Net$/ }) })
    .locator('dd');
  await expect(net).toContainText('−Rp 1.500.000');
  await expect(net.locator('span').first()).toHaveClass(/text-negative/);

  const listed = await apiAs<{ accounts: AccountDto[] }>(account, 'GET', '/api/accounts');
  expect(listed.accounts.find((a) => a.name === 'BNI Credit Card')?.balance).toBe('-2750000.0000');

  // Edit, then archive with undo.
  await page.getByRole('link', { name: /GoPay/ }).click();
  await expect(page.getByRole('heading', { name: 'GoPay' })).toBeVisible();
  await page.getByRole('button', { name: 'Edit' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit account' });
  await expect(edit.getByLabel('Opening balance')).toHaveValue('250.000');
  await edit.getByLabel('Name').fill('GoPay Wallet');
  await edit.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Changes saved.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'GoPay Wallet' })).toBeVisible();

  await page.getByRole('button', { name: 'Archive' }).click();
  await expect(page.getByText('GoPay Wallet archived.')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'Archive' })).toBeVisible();
  await page.getByRole('button', { name: 'Archive' }).click();
  await expect(
    page.getByRole('heading', { name: /GoPay Wallet/ }).getByText('Archived'),
  ).toBeVisible();

  // Archived accounts leave the totals and hide behind a toggle.
  await page.getByRole('link', { name: 'Accounts' }).first().click();
  await expect(
    page.getByRole('region', { name: 'Cash & accounts' }).getByText('GoPay Wallet'),
  ).toHaveCount(0);
  await expect(summary).toContainText('1.000.000');
  await page.getByRole('button', { name: 'Show archived (1)' }).click();
  await page
    .getByRole('region', { name: 'Archived' })
    .getByRole('link', { name: /GoPay Wallet/ })
    .click();

  // No transactions, so it can be deleted (with confirmation).
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete account' }).click();
  await expect(page).toHaveURL(/\/app\/accounts$/);
  await expect(page.getByText('GoPay Wallet deleted.')).toBeVisible();
});

test('accounts: not found and other users’ accounts', async ({ page, supabase }) => {
  const owner = await supabase.createAccount();
  const { accountId } = await apiAs<{ accountId: string }>(
    owner,
    'POST',
    '/api/onboarding',
    defaultOnboarding,
  );
  const intruder = await supabase.createAccount();
  await apiAs(intruder, 'POST', '/api/onboarding', defaultOnboarding);
  await signInDirect(page, intruder);
  await page.goto(`/app/accounts/${accountId}`);
  await expect(page.getByRole('heading', { name: 'Account not found' })).toBeVisible();
});

for (const [name, viewport, scheme] of [
  ['accounts-desktop-dark', { width: 1440, height: 900 }, 'dark'],
  ['accounts-mobile-light', { width: 390, height: 844 }, 'light'],
] as const) {
  test(`accounts render: ${name}`, async ({ browser, supabase }) => {
    const account = await supabase.createAccount();
    await apiAs(account, 'POST', '/api/onboarding', defaultOnboarding);
    await apiAs(account, 'POST', '/api/accounts', {
      name: 'GoPay',
      kind: 'e_wallet',
      openingBalance: '250000',
    });
    await apiAs(account, 'POST', '/api/accounts', {
      name: 'BNI Credit Card',
      kind: 'credit_card',
      openingBalance: '-2750000',
    });
    const context = await browser.newContext({
      baseURL: E2E.webOrigin,
      viewport,
      colorScheme: scheme,
    });
    const page = await context.newPage();
    await page.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => supabase.handle(route));
    await signInDirect(page, account);
    await page.goto('/app/accounts');
    await expect(page.getByText('BNI Credit Card')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shot(page, name);
    await context.close();
  });
}
