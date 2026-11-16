import type { CategoryDto, RecurringDetail } from '@monvora/shared';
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
const shift = (days: number) => {
  const d = new Date(`${today()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const monthsAgo = (months: number) => {
  const [y, m, d] = today().split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1 - months, Math.min(d, 28))).toISOString().slice(0, 10);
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
  const category = (key: string) => categories.find((c) => c.systemKey === key)!.id;
  return { account, accountId, category };
}

test('recurring: set up a monthly salary, recorded today and scheduled next month', async ({
  page,
  supabase,
}) => {
  const { account } = await setup(supabase);
  // The app catches up on recurring dates whenever it opens.
  const catchUp = page.waitForRequest(
    (req) => req.url().endsWith('/api/recurring/run') && req.method() === 'POST',
  );
  await signInDirect(page, account);
  await page.goto('/app');
  await catchUp;

  await page.getByRole('link', { name: 'Recurring' }).click();
  await expect(page.getByText('No recurring transactions yet')).toBeVisible();
  await page.getByRole('button', { name: 'Set one up' }).click();
  const dialog = page.getByRole('dialog', { name: 'New recurring transaction' });
  await dialog.getByRole('button', { name: 'Save schedule' }).click();
  await expect(dialog.getByText('Enter an amount greater than zero.')).toBeVisible();
  await dialog.getByRole('radio', { name: 'Income' }).click();
  await dialog.getByLabel('Amount').fill('8.500.000');
  await dialog.getByLabel('Description').fill('Salary');
  await dialog.getByRole('combobox', { name: 'Category' }).fill('Sal');
  await page.getByRole('option', { name: 'Salary' }).click();
  await expect(dialog.getByText(/^Every month on the \d+/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Save schedule' }).click();
  await expect(page.getByText('Saved. 1 date up to today recorded.')).toBeVisible();

  const row = page.getByRole('link', { name: /^Salary, every month on the/ });
  await expect(row).toContainText('+Rp 8.500.000');
  await expect(row).toContainText('Next');

  await page.goto('/app/transactions');
  await expect(
    page.getByRole('list', { name: 'Transactions' }).getByRole('button', { name: /^Salary/ }),
  ).toContainText('+Rp 8.500.000');
});

test('recurring: confirm-first bills wait for you; record with the real amount or skip', async ({
  page,
  supabase,
}) => {
  const { account, accountId, category } = await setup(supabase);
  await apiAs<RecurringDetail>(account, 'POST', '/api/recurring', {
    type: 'expense',
    accountId,
    categoryId: category('utilities'),
    amount: '400000',
    description: 'Electricity',
    frequency: 'monthly',
    startDate: monthsAgo(1),
    confirmFirst: true,
  });
  await signInDirect(page, account);
  await page.goto('/app/recurring');
  const waiting = page.getByRole('region', { name: /^Waiting for you/ });
  await expect(waiting).toContainText('Waiting for you (2)');

  await waiting.getByRole('button', { name: 'Confirm' }).first().click();
  const confirm = page.getByRole('dialog', { name: 'Record Electricity' });
  await expect(confirm.getByLabel('Amount')).toHaveValue('400.000');
  await confirm.getByLabel('Amount').fill('412.750');
  await confirm.getByRole('button', { name: 'Record transaction' }).click();
  await expect(page.getByText('Electricity recorded.')).toBeVisible();
  await expect(waiting).toContainText('Waiting for you (1)');

  await waiting.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByText('Electricity on this date skipped.')).toBeVisible();
  await expect(page.getByRole('region', { name: /^Waiting for you/ })).toHaveCount(0);

  await page.goto('/app/transactions?period=all');
  await expect(
    page.getByRole('list', { name: 'Transactions' }).getByRole('button', { name: /^Electricity/ }),
  ).toContainText('−Rp 412.750');
});

test('recurring: pause, resume, end and delete from the detail page', async ({
  page,
  supabase,
}) => {
  const { account, accountId, category } = await setup(supabase);
  const rule = await apiAs<RecurringDetail>(account, 'POST', '/api/recurring', {
    type: 'expense',
    accountId,
    categoryId: category('subscriptions'),
    amount: '186000',
    description: 'Spotify',
    frequency: 'monthly',
    startDate: shift(3),
  });
  await signInDirect(page, account);
  await page.goto(`/app/recurring/${rule.id}`);
  await expect(page.getByRole('heading', { name: 'Spotify' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Coming up' }).getByRole('listitem')).toHaveCount(
    5,
  );
  await expect(page.getByText(/Nothing recorded yet/)).toBeVisible();

  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByText('Spotify paused.')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Spotify/ }).getByText('Paused')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Coming up' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(page.getByText('Spotify resumed.')).toBeVisible();
  await page.getByRole('button', { name: 'End' }).click();
  await expect(page.getByText('Spotify ended.')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Spotify/ }).getByText('Ended')).toBeVisible();

  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete schedule' }).click();
  await expect(page.getByText('Spotify deleted.')).toBeVisible();
  await expect(page).toHaveURL(/\/app\/recurring$/);
});

test('recurring: the Overview shows what’s coming up this week', async ({ page, supabase }) => {
  const { account, accountId, category } = await setup(supabase);
  await apiAs(account, 'POST', '/api/transactions', {
    type: 'expense',
    accountId,
    categoryId: category('groceries'),
    amount: '120000',
    occurredOn: today(),
    description: 'Market',
  });
  await apiAs(account, 'POST', '/api/recurring', {
    type: 'expense',
    accountId,
    categoryId: category('housing'),
    amount: '3500000',
    description: 'Rent',
    frequency: 'monthly',
    startDate: shift(2),
  });
  await signInDirect(page, account);
  await page.goto('/app');
  const coming = page.getByRole('region', { name: 'Coming up' });
  await expect(coming.getByRole('link', { name: /Rent/ })).toContainText('−Rp 3.500.000');
});

for (const [name, viewport, scheme] of [
  ['recurring-desktop-light', { width: 1280, height: 900 }, 'light'],
  ['recurring-mobile-dark', { width: 390, height: 844 }, 'dark'],
] as const) {
  test(`recurring render: ${name}`, async ({ browser, supabase }) => {
    const { account, accountId, category } = await setup(supabase);
    const make = (body: Record<string, unknown>) =>
      apiAs<RecurringDetail>(account, 'POST', '/api/recurring', {
        accountId,
        frequency: 'monthly',
        ...body,
      });
    const salary = await make({
      type: 'income',
      categoryId: category('salary'),
      amount: '12450000',
      description: 'Salary',
      startDate: shift(9),
    });
    await make({
      type: 'expense',
      categoryId: category('housing'),
      amount: '3500000',
      description: 'Rent',
      startDate: shift(4),
    });
    await make({
      type: 'expense',
      categoryId: category('utilities'),
      amount: '400000',
      description: 'Electricity',
      startDate: monthsAgo(1),
      confirmFirst: true,
    });
    await make({
      type: 'expense',
      categoryId: category('subscriptions'),
      amount: '54990',
      description: 'Netflix',
      frequency: 'monthly',
      startDate: shift(12),
    });
    await make({
      type: 'expense',
      categoryId: category('transport'),
      amount: '150000',
      description: 'Commuter pass',
      frequency: 'weekly',
      interval: 2,
      startDate: shift(1),
    });

    const context = await browser.newContext({
      baseURL: E2E.webOrigin,
      viewport,
      colorScheme: scheme,
    });
    const page = await context.newPage();
    await page.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => supabase.handle(route));
    await signInDirect(page, account);
    await page.goto('/app/recurring');
    await expect(page.getByRole('region', { name: /^Waiting for you/ })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shot(page, name);

    await page.goto(`/app/recurring/${salary.id}`);
    await expect(page.getByRole('heading', { name: 'Salary' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shot(page, `${name}-detail`);

    await page.getByRole('button', { name: 'Edit' }).click();
    await expect(page.getByRole('dialog', { name: 'Edit recurring transaction' })).toBeVisible();
    await shot(page, `${name}-form`);
    await context.close();
  });
}
