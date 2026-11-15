import type { BudgetDetail, BudgetDto, CategoryDto } from '@monvora/shared';
import { E2E } from './support/constants';
import {
  apiAs,
  defaultOnboarding,
  expect,
  expectNoHorizontalOverflow,
  shot,
  signInDirect,
  test,
  type Account,
} from './support/fixtures';

const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
/** The first of the month, `back` months ago (YYYY-MM-01). */
const monthStart = (back: number) => {
  const [y, m] = today().split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 - back, 1));
  return d.toISOString().slice(0, 10);
};

async function setup(supabase: { createAccount: () => Promise<Account> }) {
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
  const category = (key: string) => categories.find((c) => c.systemKey === key)!;
  const spend = (key: string, amount: string, occurredOn = today(), description = '') =>
    apiAs(account, 'POST', '/api/transactions', {
      type: 'expense',
      accountId,
      categoryId: category(key).id,
      amount,
      occurredOn,
      description,
    });
  return { account, accountId, category, spend };
}

test('budgets: create, track spending, go over, archive with undo, delete', async ({
  page,
  supabase,
}) => {
  const { account, spend } = await setup(supabase);
  await spend('groceries', '420000', today(), 'Supermarket');
  await spend('eating_out', '180000', today(), 'Dinner');
  await spend('transport', '50000', today(), 'Ojek'); // not in the budget

  await signInDirect(page, account);
  await page.goto('/app');
  await page.getByRole('link', { name: 'Budgets' }).click();
  await expect(page).toHaveURL(/\/app\/budgets$/);
  await expect(page.getByText('No budgets yet')).toBeVisible();

  // The form explains what's missing.
  await page.getByRole('button', { name: 'Create a budget' }).click();
  const dialog = page.getByRole('dialog', { name: 'New budget' });
  await dialog.getByRole('button', { name: 'Create budget' }).click();
  await expect(dialog.getByText('Enter a limit greater than zero.')).toBeVisible();
  await expect(dialog.getByText('Choose at least one category.')).toBeVisible();

  await dialog.getByLabel('Name').fill('Food');
  await dialog.getByLabel('Limit per month').fill('1.000.000');
  await dialog.getByText('Groceries', { exact: true }).click();
  await dialog.getByText('Eating out', { exact: true }).click();
  await dialog.getByRole('button', { name: 'Create budget' }).click();
  await expect(page.getByText('Food budget created.')).toBeVisible();
  await expect(dialog).toBeHidden();

  const row = page.getByRole('link', { name: 'Food, monthly budget' });
  await expect(row).toContainText('Rp 600.000');
  await expect(row).toContainText('Rp 400.000 left');
  await expect(page.getByRole('region', { name: 'This month' })).toContainText('Rp 1.000.000');

  // Detail: figures and the period's transactions (transport excluded).
  await row.click();
  await expect(page.getByRole('heading', { name: 'Food' })).toBeVisible();
  await expect(page.getByText('Monthly · Eating out, Groceries')).toBeVisible();
  const ledger = page.getByRole('list', { name: 'Budget transactions' });
  await expect(ledger.getByRole('button', { name: /^Supermarket/ })).toBeVisible();
  await expect(ledger.getByRole('button', { name: /^Dinner/ })).toBeVisible();
  await expect(ledger.getByRole('button', { name: /^Ojek/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Previous period' })).toBeDisabled();

  // Lowering the limit below what's spent puts it over.
  await page.getByRole('button', { name: 'Edit' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit budget' });
  await expect(edit.getByLabel('Limit per month')).toHaveValue('1.000.000');
  await expect(edit.getByText('A new limit applies from this month on.')).toBeVisible();
  await edit.getByLabel('Limit per month').fill('500.000');
  await edit.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Changes saved.')).toBeVisible();
  const period = page.getByRole('region', { name: 'Period summary' });
  await expect(period.getByText('Over budget')).toBeVisible();
  await expect(period.getByText('Over by')).toBeVisible();

  // The list raises it as a problem.
  await page.getByRole('link', { name: 'Budgets' }).first().click();
  await expect(page.getByText('Over budget', { exact: true }).first()).toBeVisible();

  // Archive with undo, then delete.
  await page.getByRole('link', { name: 'Food, monthly budget' }).click();
  await page.getByRole('button', { name: 'Archive' }).click();
  await expect(page.getByText('Food archived.')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'Archive' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete budget' }).click();
  await expect(page.getByText('Food deleted.')).toBeVisible();
  await expect(page).toHaveURL(/\/app\/budgets$/);
  await expect(page.getByText('No budgets yet')).toBeVisible();
});

test('budgets: history keeps old limits, and periods can be browsed', async ({
  page,
  supabase,
}) => {
  const { account, category, spend } = await setup(supabase);
  const budget = await apiAs<BudgetDto>(account, 'POST', '/api/budgets', {
    name: 'Groceries',
    period: 'month',
    startDate: monthStart(2),
    categoryIds: [category('groceries').id],
    amount: '2000000',
  });
  await spend('groceries', '2300000', monthStart(2).replace(/01$/, '10'), 'Big shop');
  await spend('groceries', '1200000', monthStart(1).replace(/01$/, '12'), 'Monthly shop');
  await apiAs(account, 'PATCH', `/api/budgets/${budget.id}`, { amount: '2500000', version: 1 });

  await signInDirect(page, account);
  await page.goto(`/app/budgets/${budget.id}`);
  const history = page.getByRole('region', { name: 'History' });
  await expect(history.getByRole('button')).toHaveCount(3);
  await expect(history.getByRole('button').nth(0)).toContainText('now');
  await expect(history.getByRole('button').nth(0)).toContainText('Rp 2.500.000');
  await expect(history.getByRole('button').nth(1)).toContainText('Rp 1.200.000');
  await expect(history.getByRole('button').nth(1)).toContainText('Rp 2.000.000');
  await expect(history.getByRole('button').nth(2)).toContainText('Over');
  await expect(page.getByRole('region', { name: 'Limit changes' })).toContainText('Rp 2.000.000');

  // Step back a month: a finished period with its own limit.
  await page.getByRole('button', { name: 'Previous period' }).click();
  await expect(page).toHaveURL(new RegExp(`date=${monthStart(1)}`));
  const period = page.getByRole('region', { name: 'Period summary' });
  await expect(period.getByText('Within budget')).toBeVisible();
  await expect(period).toContainText('Rp 800.000');
  await expect(
    page
      .getByRole('list', { name: 'Budget transactions' })
      .getByRole('button', { name: /^Monthly shop/ }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Back to current' }).click();
  await expect(page).not.toHaveURL(/date=/);
  await expect(period.getByText('This month')).toBeVisible();
});

for (const [name, viewport, scheme] of [
  ['budgets-desktop-light', { width: 1280, height: 900 }, 'light'],
  ['budgets-mobile-dark', { width: 390, height: 844 }, 'dark'],
] as const) {
  test(`budgets render: ${name}`, async ({ browser, supabase }) => {
    const { account, category, spend } = await setup(supabase);
    const make = (body: Record<string, unknown>) =>
      apiAs<BudgetDto>(account, 'POST', '/api/budgets', body);
    const food = await make({
      name: 'Food',
      period: 'month',
      categoryIds: [category('groceries').id, category('eating_out').id],
      amount: '3000000',
    });
    await make({
      name: 'Transport',
      period: 'month',
      categoryIds: [category('transport').id],
      amount: '600000',
    });
    await make({
      name: 'Fun',
      period: 'month',
      categoryIds: [category('entertainment').id],
      amount: '400000',
    });
    await make({
      name: 'Coffee',
      period: 'week',
      categoryIds: [category('subscriptions').id],
      amount: '150000',
    });
    await make({
      name: 'Year-end trip',
      period: 'custom',
      startDate: monthStart(-1),
      endDate: monthStart(-1).replace(/01$/, '20'),
      categoryIds: [category('travel').id],
      amount: '7500000',
    });
    await spend('groceries', '1250000', today(), 'Supermarket');
    await spend('eating_out', '310500', today(), 'Lunch with the team');
    await spend('transport', '560000', today(), 'Fuel and tolls');
    await spend('entertainment', '455000', today(), 'Concert tickets');

    const context = await browser.newContext({
      baseURL: E2E.webOrigin,
      viewport,
      colorScheme: scheme,
    });
    const page = await context.newPage();
    await page.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => supabase.handle(route));
    await signInDirect(page, account);
    await page.goto('/app/budgets');
    await expect(page.getByRole('link', { name: 'Food, monthly budget' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shot(page, name);

    await page.goto(`/app/budgets/${food.id}`);
    await expect(page.getByRole('heading', { name: 'Food' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Budget transactions' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shot(page, `${name}-detail`);

    await page.getByRole('button', { name: 'Edit' }).click();
    await expect(page.getByRole('dialog', { name: 'Edit budget' })).toBeVisible();
    await shot(page, `${name}-form`);
    await context.close();
  });
}

test('budgets: the API detail matches what the page shows', async ({ supabase }) => {
  const { account, category, spend } = await setup(supabase);
  const budget = await apiAs<BudgetDto>(account, 'POST', '/api/budgets', {
    name: 'Health',
    period: 'month',
    categoryIds: [category('health').id],
    amount: '1000000',
  });
  await spend('health', '250000.75');
  const detail = await apiAs<BudgetDetail>(account, 'GET', `/api/budgets/${budget.id}`);
  expect(detail.current).toMatchObject({ spent: '250000.7500', remaining: '749999.2500' });
});
