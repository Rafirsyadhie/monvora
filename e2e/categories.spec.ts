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

test('categories: create, nest, rename, archive with undo, cascade, restore, delete', async ({
  page,
  supabase,
}) => {
  const account = await supabase.createAccount();
  await apiAs(account, 'POST', '/api/onboarding', defaultOnboarding);
  await signInDirect(page, account);
  await page.goto('/app/settings');
  await page.getByRole('link', { name: 'Categories' }).click();
  await expect(page).toHaveURL(/\/app\/settings\/categories$/);
  const list = page.getByRole('list', { name: 'Expense categories' });
  await expect(list.getByText('Groceries', { exact: true })).toBeVisible();

  // New top-level category.
  await page.getByRole('button', { name: 'New category' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Pets');
  await dialog.getByRole('button', { name: 'Add category' }).click();
  await expect(page.getByText('Pets added.')).toBeVisible();

  // Duplicate sibling name is refused on the field.
  await page.getByRole('button', { name: 'New category' }).click();
  await dialog.getByLabel('Name').fill('pets');
  await dialog.getByRole('button', { name: 'Add category' }).click();
  await expect(dialog.getByText('There’s already a category with this name here.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  // Subcategory under Groceries.
  await page.getByRole('button', { name: 'Actions for Groceries' }).click();
  await page.getByRole('menuitem', { name: 'Add subcategory' }).click();
  await dialog.getByLabel('Name').fill('Fresh market');
  await dialog.getByRole('button', { name: 'Add category' }).click();
  await expect(list.getByText('Fresh market')).toBeVisible();

  // Rename.
  await page.getByRole('button', { name: 'Actions for Pets' }).click();
  await page.getByRole('menuitem', { name: 'Rename or move' }).click();
  await dialog.getByLabel('Name').fill('Pets & vet');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(list.getByText('Pets & vet')).toBeVisible();

  // Archive with undo.
  await page.getByRole('button', { name: 'Actions for Pets & vet' }).click();
  await page.getByRole('menuitem', { name: 'Archive' }).click();
  await expect(page.getByText('Pets & vet archived.')).toBeVisible();
  await expect(list.getByText('Pets & vet')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(list.getByText('Pets & vet')).toBeVisible();

  // Archiving a parent asks first, and takes its subcategories along.
  await page.getByRole('button', { name: 'Actions for Groceries' }).click();
  await page.getByRole('menuitem', { name: 'Archive' }).click();
  await expect(page.getByRole('alertdialog')).toContainText('subcategories will be archived too');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Archive' }).click();
  await expect(list.getByText('Groceries', { exact: true })).toHaveCount(0);
  await expect(list.getByText('Fresh market')).toHaveCount(0);

  await page.getByRole('button', { name: 'Show archived (2)' }).click();
  await expect(list.getByText('Fresh market')).toBeVisible();
  await page.getByRole('button', { name: 'Actions for Groceries' }).click();
  await page.getByRole('menuitem', { name: 'Restore' }).click();
  await expect(page.getByText('Groceries restored.')).toBeVisible();

  // Unused categories can be deleted, with confirmation.
  await page.getByRole('button', { name: 'Actions for Pets & vet' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete category' }).click();
  await expect(page.getByText('Pets & vet deleted.')).toBeVisible();
  await expect(list.getByText('Pets & vet')).toHaveCount(0);

  // Income has its own list.
  await page.getByRole('radio', { name: 'Income' }).click();
  await expect(
    page.getByRole('list', { name: 'Income categories' }).getByText('Salary'),
  ).toBeVisible();
});

for (const [name, viewport, scheme] of [
  ['categories-mobile-dark', { width: 390, height: 844 }, 'dark'],
] as const) {
  test(`categories render: ${name}`, async ({ browser, supabase }) => {
    const account = await supabase.createAccount();
    await apiAs(account, 'POST', '/api/onboarding', defaultOnboarding);
    const context = await browser.newContext({
      baseURL: E2E.webOrigin,
      viewport,
      colorScheme: scheme,
    });
    const page = await context.newPage();
    await page.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => supabase.handle(route));
    await signInDirect(page, account);
    await page.goto('/app/settings/categories');
    await expect(page.getByText('Groceries')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shot(page, name);
    await context.close();
  });
}
