import type { Page } from '@playwright/test';
import type { CategoryDto } from '@monvora/shared';
import { E2E } from './support/constants';
import {
  apiAs,
  defaultOnboarding,
  expect,
  expectNoHorizontalOverflow,
  signInDirect,
  test,
  type Account,
} from './support/fixtures';

const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());

async function seed(supabase: { createAccount: () => Promise<Account> }) {
  const account = await supabase.createAccount();
  const { accountId } = await apiAs<{ accountId: string }>(
    account,
    'POST',
    '/api/onboarding',
    defaultOnboarding,
  );
  const { categories } = await apiAs<{ categories: CategoryDto[] }>(
    account,
    'GET',
    '/api/categories',
  );
  const cat = (key: string) => categories.find((c) => c.systemKey === key)!.id;
  await apiAs(account, 'POST', '/api/transactions', {
    type: 'income',
    accountId,
    categoryId: cat('salary'),
    amount: '15000000',
    occurredOn: today(),
    description: 'Salary',
  });
  await apiAs(account, 'POST', '/api/transactions', {
    type: 'expense',
    accountId,
    categoryId: cat('groceries'),
    amount: '450000',
    occurredOn: today(),
    description: 'Groceries',
  });
  return account;
}

const headings = (page: Page) => page.locator('main h2').allTextContents();

test('dashboard: hide and reorder sections, saved per user, then reset', async ({
  page,
  supabase,
}) => {
  const account = await seed(supabase);
  await signInDirect(page, account);
  await page.goto('/app');
  await expect(page.getByRole('region', { name: 'Where the money went' })).toBeVisible();
  const before = await headings(page);
  expect(before.indexOf('Budgets')).toBeLessThan(before.indexOf('Accounts'));

  await page.getByRole('button', { name: 'Customize' }).click();
  const dialog = page.getByRole('dialog', { name: 'Customize your overview' });
  const sections = dialog.getByRole('list', { name: 'Sections' });
  await expect(sections.getByRole('listitem')).toHaveCount(9);
  await expect(dialog.getByRole('button', { name: 'Move Key figures up' })).toBeDisabled();
  await sections.getByText('Where the money went', { exact: true }).click();
  await expect(sections.getByRole('checkbox', { name: /Where the money went/ })).not.toBeChecked();
  // Accounts to the top, by keyboard.
  const up = dialog.getByRole('button', { name: 'Move Accounts up' });
  await up.focus();
  for (let i = 0; i < 8; i += 1) await page.keyboard.press('Enter');
  await expect(up).toBeDisabled();
  await expect(sections.getByRole('listitem').first()).toContainText('Accounts');
  await dialog.getByRole('button', { name: 'Save layout' }).click();
  await expect(page.getByText('Overview updated.')).toBeVisible();

  await expect(page.getByRole('region', { name: 'Where the money went' })).toHaveCount(0);
  await expect(page.getByText('1 section is hidden.')).toBeVisible();
  let after = await headings(page);
  expect(after.indexOf('Accounts')).toBeLessThan(after.indexOf('Budgets'));

  // Saved on the account: it survives a reload.
  await page.reload();
  await expect(page.getByRole('region', { name: 'Accounts' })).toBeVisible();
  after = await headings(page);
  expect(after).not.toContain('Where the money went');
  expect(after.indexOf('Accounts')).toBeLessThan(after.indexOf('Budgets'));
  const me = await apiAs<{ preferences: { dashboard: { order: string[]; hidden: string[] } } }>(
    account,
    'GET',
    '/api/me',
  );
  expect(me.preferences.dashboard.order[0]).toBe('accounts');
  expect(me.preferences.dashboard.hidden).toEqual(['spending']);

  // Phones follow the order exactly: Accounts before the key figures.
  await page.setViewportSize({ width: 390, height: 844 });
  const mobile = await headings(page);
  expect(mobile.findIndex((h) => h === 'Accounts')).toBeLessThan(
    mobile.findIndex((h) => h.startsWith('Key figures')),
  );
  await expectNoHorizontalOverflow(page);

  await page.getByRole('button', { name: 'Customize' }).click();
  await dialog.getByRole('button', { name: 'Reset to default' }).click();
  await expect(page.getByText('Overview reset to the default layout.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Where the money went' })).toBeVisible();
  await expect(page.getByText(/sections? (is|are) hidden/)).toHaveCount(0);
});

for (const [name, viewport, scheme] of [
  ['dashboard-desktop-light', { width: 1280, height: 900 }, 'light'],
  ['dashboard-mobile-dark', { width: 390, height: 844 }, 'dark'],
] as const) {
  test(`dashboard render: ${name}`, async ({ browser, supabase }) => {
    const account = await seed(supabase);
    const context = await browser.newContext({
      baseURL: E2E.webOrigin,
      viewport,
      colorScheme: scheme,
    });
    const page = await context.newPage();
    await page.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => supabase.handle(route));
    await signInDirect(page, account);
    await page.goto('/app');
    await page.getByRole('button', { name: 'Customize' }).click();
    await expect(page.getByRole('dialog', { name: 'Customize your overview' })).toBeVisible();
    await page.screenshot({ path: `e2e/.output/screens/${name}.png` });
    await context.close();
  });
}
