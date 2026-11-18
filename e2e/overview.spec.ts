import type { AccountDto, CategoryDto } from '@monvora/shared';
import { E2E } from './support/constants';
import {
  apiAs,
  defaultOnboarding,
  expect,
  expectNoHorizontalOverflow,
  sessionFor,
  shot,
  signInDirect,
  test,
  type Account,
} from './support/fixtures';

const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
/** A day in the month `back` months ago (YYYY-MM-DD). */
const dayInMonth = (back: number, day: number) => {
  const [y, m] = today().split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 - back, day)).toISOString().slice(0, 10);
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
  const record = (body: Record<string, unknown>) =>
    apiAs(account, 'POST', '/api/transactions', { occurredOn: today(), ...body });
  return { account, accountId, category, record };
}

/** A realistic month: salary, rent, groceries, a card, a transfer, budgets. */
async function seed(s: Awaited<ReturnType<typeof setup>>) {
  const { account, accountId, category, record } = s;
  const wallet = await apiAs<AccountDto>(account, 'POST', '/api/accounts', {
    name: 'GoPay',
    kind: 'e_wallet',
    openingBalance: '150000',
  });
  const card = await apiAs<AccountDto>(account, 'POST', '/api/accounts', {
    name: 'BNI Credit Card',
    kind: 'credit_card',
    openingBalance: '-1250000',
  });
  const exp = (key: string, amount: string, description: string, accountOverride?: string) =>
    record({
      type: 'expense',
      accountId: accountOverride ?? accountId,
      categoryId: category(key),
      amount,
      description,
    });
  await record({
    type: 'income',
    accountId,
    categoryId: category('salary'),
    amount: '12450000',
    description: 'Salary',
  });
  await exp('housing', '3500000', 'Rent');
  await exp('groceries', '1250000', 'Supermarket');
  await exp('eating_out', '310500', 'Lunch with the team', wallet.id);
  await exp('transport', '560000', 'Fuel and tolls', card.id);
  await exp('entertainment', '455000', 'Concert tickets', card.id);
  await exp('health', '185000', 'Pharmacy');
  await record({
    type: 'transfer',
    accountId,
    counterAccountId: wallet.id,
    amount: '500000',
    description: 'Top up GoPay',
  });
  await record({
    type: 'expense',
    accountId,
    categoryId: category('groceries'),
    amount: '2750000',
    occurredOn: dayInMonth(1, 12),
    description: 'Last month shop',
  });
  const budget = (name: string, key: string, amount: string) =>
    apiAs(account, 'POST', '/api/budgets', {
      name,
      period: 'month',
      categoryIds: [category(key)],
      amount,
    });
  await budget('Food', 'groceries', '3000000');
  await budget('Fun', 'entertainment', '400000');
  await budget('Transport', 'transport', '600000');
}

test('overview: first run guides to the first transaction, then shows the statement', async ({
  page,
  supabase,
}) => {
  const s = await setup(supabase);
  await signInDirect(page, s.account);
  await page.goto('/app');
  const start = page.getByRole('region', { name: 'Get started' });
  await expect(start).toBeVisible();
  await expect(start.getByText('Add the accounts you use (done)')).toBeAttached();
  await expect(page.getByRole('region', { name: 'Accounts' })).toContainText('Rp 1.000.000');

  await start.getByRole('button', { name: 'New transaction' }).click();
  const dialog = page.getByRole('dialog', { name: 'New transaction' });
  await dialog.getByLabel('Amount').fill('85.000');
  await dialog.getByRole('combobox', { name: 'Category' }).fill('Eating');
  await page.getByRole('option', { name: 'Eating out' }).click();
  await dialog.getByLabel('Description').fill('Bakso');
  await dialog.getByRole('button', { name: 'Add transaction' }).click();
  await expect(page.getByText('Expense added.')).toBeVisible();

  await expect(start).toHaveCount(0);
  const figures = page.getByRole('region', { name: /^Key figures/ });
  await expect(figures).toContainText(/Spent(\d+%)?Rp\s85\.000/);
  await expect(page.getByRole('region', { name: 'Where the money went' })).toContainText(
    'Eating out',
  );
  await expect(
    page.getByRole('list', { name: 'Recent transactions' }).getByRole('button', { name: /^Bakso/ }),
  ).toBeVisible();
});

test('overview: statement, categories, budgets, net worth and periods from real data', async ({
  page,
  supabase,
}) => {
  const s = await setup(supabase);
  await seed(s);
  await signInDirect(page, s.account);
  await page.goto('/app');

  // Key figures: what's left and what's spent, transfers excluded.
  const figures = page.getByRole('region', { name: /^Key figures/ });
  await expect(figures).toContainText('Left overRp 6.189.500');
  await expect(figures).toContainText(/Spent(\d+%)?Rp\s6\.260\.500/);
  await expect(figures).toContainText('1 transfer between your accounts, not counted');
  await expect(figures.getByRole('link', { name: 'Net worth' })).toHaveAttribute(
    'href',
    '/app/net-worth',
  );

  // Categories, largest first, linking to the filtered ledger.
  const spending = page.getByRole('region', { name: 'Where the money went' });
  const rows = spending.getByRole('link');
  await expect(rows.first()).toContainText('Housing');
  await expect(rows.first()).toContainText('56%');
  await rows.filter({ hasText: 'Groceries' }).click();
  await expect(page).toHaveURL(/\/app\/transactions\?category=/);
  await expect(
    page.getByRole('list', { name: 'Transactions' }).getByRole('button', { name: /^Supermarket/ }),
  ).toBeVisible();
  await page.goBack();

  // Budget problems are raised; the most urgent budget comes first.
  await expect(page.getByText('A budget is over its limit')).toBeVisible();
  await expect(page.getByText('A budget is near its limit')).toBeVisible();
  const budgets = page.getByRole('region', { name: 'Budgets' });
  await expect(budgets.getByRole('listitem').first().getByRole('link')).toHaveAccessibleName('Fun');

  // Net worth: assets minus what's owed on the card.
  const worth = page.getByRole('region', { name: 'Accounts' });
  await expect(worth).toContainText('Owed');
  await expect(worth).toContainText('BNI Credit Card');
  // 5.265.000 (BCA) + 339.500 (GoPay) − 2.265.000 (card).
  await expect(worth).toContainText('Rp 3.339.500');
  const net = (await apiAs<{ summary: { net: string } }>(s.account, 'GET', '/api/accounts')).summary
    .net;
  expect(net).toBe('3339500.0000');

  // Last month: a different statement.
  await page.getByRole('radio', { name: 'Last month' }).click();
  await expect(page).toHaveURL(/period=last_month/);
  await expect(figures).toContainText(/Spent(\d+%)?Rp\s2\.750\.000/);
  await expect(figures.getByRole('link', { name: 'Overspent' })).toBeVisible();

  // Custom range: dates appear and drive the URL.
  await page.getByRole('radio', { name: 'Custom' }).click();
  await expect(page).toHaveURL(/period=custom&from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}/);
  await expect(page.getByText('From', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'This month' }).click();
  await expect(page).not.toHaveURL(/period=/);
  await expect(figures).toContainText(/Spent(\d+%)?Rp\s6\.260\.500/);
});

test('overview: loading and error states recover', async ({ page, supabase }) => {
  const s = await setup(supabase);
  await signInDirect(page, s.account);
  let fail = true;
  await page.route('**/api/overview**', async (route) => {
    if (fail) {
      await new Promise((r) => setTimeout(r, 400));
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({
          error: { code: 'INTERNAL', message: 'Something went wrong on our side.' },
        }),
      });
    } else {
      await route.continue();
    }
  });
  await page.goto('/app');
  await expect(page.getByLabel('Loading overview')).toBeVisible();
  await expect(page.getByText('Couldn’t load your overview')).toBeVisible({ timeout: 15_000 });
  fail = false;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('region', { name: 'Get started' })).toBeVisible();
});

for (const [name, viewport, scheme] of [
  ['overview-desktop-light', { width: 1280, height: 900 }, 'light'],
  ['overview-desktop-dark', { width: 1280, height: 900 }, 'dark'],
  ['overview-mobile-light', { width: 390, height: 844 }, 'light'],
  ['overview-mobile-dark', { width: 390, height: 844 }, 'dark'],
] as const) {
  test(`overview render: ${name}`, async ({ browser, supabase }) => {
    const s = await setup(supabase);
    await seed(s);
    const context = await browser.newContext({
      baseURL: E2E.webOrigin,
      viewport,
      colorScheme: scheme,
    });
    const page = await context.newPage();
    await page.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => supabase.handle(route));
    await signInDirect(page, s.account);
    await page.goto('/app');
    await expect(page.getByRole('region', { name: 'Where the money went' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Accounts' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shot(page, name);
    await context.close();
  });
}

test('overview: key figures and the spending pace, readable by keyboard', async ({
  page,
  supabase,
  browser,
}) => {
  const demo = await supabase.createDemoAccount();
  await signInDirect(page, demo);
  await page.goto('/app');

  const figures = page.getByRole('region', { name: /^Key figures/ });
  for (const label of ['Left over', 'Spent', 'Net worth', 'Due in 7 days']) {
    await expect(figures.getByRole('link', { name: label, exact: true })).toBeVisible();
  }
  await expect(figures).toContainText(/than this point last month/);

  const pace = page.getByRole('region', { name: 'Spending pace' });
  await expect(pace).toContainText('By the same day last month');
  const chart = pace.getByRole('group', {
    name: /Spending this month against last month, by day/,
  });
  await chart.focus();
  const readout = pace.getByRole('status');
  await expect(readout).toContainText(/Day \d+/);
  await expect(readout).toContainText('This month');
  await page.keyboard.press('Home');
  await expect(readout).toContainText('Day 1');
  await page.keyboard.press('End');
  await expect(readout).toContainText('Day 30');
  await shot(page, 'overview-statement-desktop-light');

  const context = await browser.newContext({
    baseURL: E2E.webOrigin,
    viewport: { width: 375, height: 812 },
    colorScheme: 'dark',
    isMobile: true,
    hasTouch: true,
  });
  const phone = await context.newPage();
  await phone.addInitScript(
    (value) => localStorage.setItem('monvora.auth', value),
    JSON.stringify(await sessionFor(demo)),
  );
  await phone.goto('/app');
  await expect(phone.getByRole('region', { name: 'Spending pace' })).toBeVisible();
  await expectNoHorizontalOverflow(phone);
  await shot(phone, 'overview-statement-phone-dark');
  await phone.screenshot({ path: 'e2e/.output/screens/overview-statement-phone-dark-top.png' });
  await context.close();
});
