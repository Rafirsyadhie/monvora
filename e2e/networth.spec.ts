import type { AccountDto, AccountsSummary, AssetDetail, CategoryDto } from '@monvora/shared';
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
  return { account, accountId };
}

test('net worth: add an estimate, update it and archive it; balances never change', async ({
  page,
  supabase,
}) => {
  const { account } = await setup(supabase);
  const before = (await apiAs<{ summary: AccountsSummary }>(account, 'GET', '/api/accounts'))
    .summary;
  await signInDirect(page, account);
  await page.goto('/app');
  await page.getByRole('link', { name: 'Net worth' }).first().click();
  await expect(page).toHaveURL(/\/app\/net-worth$/);
  await expect(page.getByText('Own a home, a vehicle or valuables?')).toBeVisible();
  const headline = page.getByRole('region', { name: 'Net worth today' });
  await expect(headline).toContainText('Rp 1.000.000');

  await page.getByRole('button', { name: 'Add an asset' }).first().click();
  const form = page.getByRole('dialog', { name: 'Add an asset' });
  await form.getByLabel('Name').fill('House in Depok');
  await form.getByLabel('Estimated value').fill('1.500.000.000');
  await form.getByRole('button', { name: 'Add asset' }).click();
  await expect(page.getByText('House in Depok added to your net worth.')).toBeVisible();
  await expect(headline).toContainText('Rp 1.501.000.000');
  const estimates = page.getByRole('list', { name: 'Estimated assets' });
  await expect(estimates.getByRole('link', { name: 'House in Depok', exact: true })).toBeVisible();

  // Something already tracked as an account can't be added again.
  await page.getByRole('button', { name: 'Add an asset' }).click();
  await form.getByLabel('Name').fill('bca payroll');
  await form.getByLabel('Estimated value').fill('1.000.000');
  await form.getByRole('button', { name: 'Add asset' }).click();
  await expect(form.getByText('“BCA Payroll” is already an account')).toBeVisible();
  await form.getByRole('button', { name: 'Cancel' }).click();

  // A new value on the same day replaces the first.
  await estimates.getByRole('link', { name: 'House in Depok', exact: true }).click();
  await page.getByRole('button', { name: 'Update value' }).click();
  const value = page.getByRole('dialog', { name: 'Update House in Depok' });
  await expect(value.getByText('Replaces the value of Rp 1.500.000.000')).toBeVisible();
  await value.getByLabel('Estimated value').fill('1.600.000.000');
  await value.getByLabel('Note').fill('Agent’s appraisal');
  await value.getByRole('button', { name: 'Update value' }).click();
  await expect(page.getByText('Value updated.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Value', exact: true })).toContainText(
    'Rp 1.600.000.000',
  );
  const values = page.getByRole('list', { name: 'Values' });
  await expect(values.getByRole('listitem')).toHaveCount(1);
  await expect(values.getByRole('listitem')).toContainText('Agent’s appraisal');
  await expect(values.getByRole('button')).toBeDisabled(); // the last value stays

  // The Overview shows the estimate apart from account balances.
  await page.goto('/app');
  const accounts = page.getByRole('region', { name: 'Accounts' });
  await expect(accounts).toContainText('Estimated assets');
  await expect(accounts).toContainText('In accounts');
  await expect(accounts).toContainText('Rp 1.601.000.000');

  // Sold: archive it. It stops counting from today.
  await page.goto('/app/net-worth');
  await estimates.getByRole('link', { name: 'House in Depok', exact: true }).click();
  await page.getByRole('button', { name: 'Archive' }).click();
  await expect(page.getByText('House in Depok archived.')).toBeVisible();
  await page.getByRole('link', { name: 'Net worth', exact: true }).first().click();
  await expect(headline).toContainText('Rp 1.000.000');
  await page.getByRole('button', { name: 'Show archived assets' }).click();
  await expect(page.getByRole('region', { name: 'Archived assets' })).toContainText(
    'House in Depok',
  );

  const after = (await apiAs<{ summary: AccountsSummary }>(account, 'GET', '/api/accounts'))
    .summary;
  expect(after).toEqual(before);
});

test('net worth: month-end history as a chart and as a table', async ({ page, supabase }) => {
  const { account } = await setup(supabase);
  await apiAs(account, 'POST', '/api/accounts', {
    name: 'Mandiri Savings',
    kind: 'savings',
    openingBalance: '10000000',
    openingDate: dayInMonth(3, 1),
  });
  await apiAs(account, 'POST', '/api/assets', {
    name: 'Car',
    category: 'vehicle',
    value: '200000000',
    valuedOn: dayInMonth(2, 1),
  });
  await signInDirect(page, account);
  await page.goto('/app/net-worth');

  const chart = page.getByRole('group', { name: /^Net worth,/ });
  await expect(chart).toBeVisible();
  await chart.focus();
  const readout = chart.getByRole('status');
  await expect(readout).toContainText('Today');
  await expect(readout).toContainText('Rp 211.000.000');
  await page.keyboard.press('ArrowLeft');
  // Last month's end: the onboarding account only opened today.
  await expect(readout).toContainText('Rp 210.000.000');
  await page.keyboard.press('Home');
  await expect(readout).toContainText('Rp 10.000.000');

  await page.getByRole('radio', { name: 'Table' }).click();
  const rows = page.getByRole('table').getByRole('row');
  await expect(rows).toHaveCount(5); // header + 3 month ends + today
  await expect(rows.nth(1)).toContainText('Today');
  await expect(rows.nth(1)).toContainText('Rp 211.000.000');
  await expect(rows.nth(4)).toContainText('Rp 10.000.000');
  await expect(page.getByRole('region', { name: 'Net worth today' })).toContainText(
    '+Rp 1.000.000',
  );
});

/** A year of realistic history: payroll, savings, a mortgage, a card and estimates. */
async function seed(account: Account, accountId: string) {
  const { categories } = await apiAs<{ categories: CategoryDto[] }>(
    account,
    'GET',
    '/api/categories',
  );
  const category = (key: string) => categories.find((c) => c.systemKey === key)!.id;
  await apiAs(account, 'PATCH', `/api/accounts/${accountId}`, {
    openingBalance: '8500000',
    openingDate: dayInMonth(11, 1),
    version: 1,
  });
  const savings = await apiAs<AccountDto>(account, 'POST', '/api/accounts', {
    name: 'Jago Savings',
    kind: 'savings',
    openingBalance: '25000000',
    openingDate: dayInMonth(11, 1),
  });
  await apiAs(account, 'POST', '/api/accounts', {
    name: 'Bibit Mutual Funds',
    kind: 'investment',
    openingBalance: '40000000',
    openingDate: dayInMonth(6, 1),
  });
  await apiAs(account, 'POST', '/api/accounts', {
    name: 'BNI Credit Card',
    kind: 'credit_card',
    openingBalance: '-3200000',
    openingDate: dayInMonth(4, 1),
  });
  await apiAs(account, 'POST', '/api/accounts', {
    name: 'KPR Mandiri',
    kind: 'loan',
    openingBalance: '-350000000',
    openingDate: dayInMonth(11, 1),
  });
  for (let back = 11; back >= 1; back -= 1) {
    await apiAs(account, 'POST', '/api/transactions', {
      type: 'income',
      accountId,
      categoryId: category('salary'),
      amount: '18500000',
      occurredOn: dayInMonth(back, 25),
    });
    await apiAs(account, 'POST', '/api/transactions', {
      type: 'expense',
      accountId,
      categoryId: category('groceries'),
      amount: back % 3 === 0 ? '14200000' : '11800000',
      occurredOn: dayInMonth(back, 27),
    });
    await apiAs(account, 'POST', '/api/transactions', {
      type: 'transfer',
      accountId,
      counterAccountId: savings.id,
      amount: '4000000',
      occurredOn: dayInMonth(back, 26),
    });
  }
  const asset = (body: Record<string, unknown>) =>
    apiAs<AssetDetail>(account, 'POST', '/api/assets', body);
  const house = await asset({
    name: 'House in Depok',
    category: 'real_estate',
    value: '850000000',
    valuedOn: dayInMonth(11, 1),
  });
  await apiAs(account, 'POST', `/api/assets/${house.id}/valuations`, {
    value: '910000000',
    valuedOn: dayInMonth(4, 15),
    note: 'Agent’s appraisal',
  });
  const car = await asset({
    name: 'Honda HR-V',
    category: 'vehicle',
    value: '320000000',
    valuedOn: dayInMonth(8, 10),
  });
  await apiAs(account, 'POST', `/api/assets/${car.id}/valuations`, {
    value: '295000000',
    valuedOn: dayInMonth(1, 5),
  });
  await asset({
    name: 'Rolex Submariner',
    category: 'valuables',
    currency: 'USD',
    value: '9500',
    valuedOn: dayInMonth(2, 1),
  });
  await asset({
    name: 'Batik collection',
    category: 'valuables',
    value: '15000000',
    valuedOn: dayInMonth(1, 1),
    includeInNetWorth: false,
  });
  return house;
}

for (const [name, viewport, scheme] of [
  ['networth-desktop-light', { width: 1280, height: 900 }, 'light'],
  ['networth-mobile-dark', { width: 390, height: 844 }, 'dark'],
] as const) {
  test(`net worth render: ${name}`, async ({ browser, supabase }) => {
    const { account, accountId } = await setup(supabase);
    const house = await seed(account, accountId);
    const context = await browser.newContext({
      baseURL: E2E.webOrigin,
      viewport,
      colorScheme: scheme,
    });
    const page = await context.newPage();
    await page.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => supabase.handle(route));
    await signInDirect(page, account);
    await page.goto('/app/net-worth');
    const chart = page.getByRole('group', { name: /^Net worth,/ });
    await expect(chart).toBeVisible();
    await expect(page.getByRole('list', { name: 'Estimated assets' })).toContainText('Not counted');
    await expectNoHorizontalOverflow(page);
    await shot(page, name);
    // Hovering a month shows its figures.
    // Centred, clear of the phone's bottom bar.
    await chart.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const box = (await chart.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.55, box.y + box.height / 2);
    await expect(chart.getByRole('status')).toBeVisible();
    await page.screenshot({ path: `e2e/.output/screens/${name}-hover.png` });
    await page.goto(`/app/net-worth/assets/${house.id}`);
    await expect(page.getByRole('region', { name: 'Value', exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shot(page, `${name}-asset`);
    await page.goto('/app');
    const accounts = page.getByRole('region', { name: 'Accounts' });
    await expect(accounts).toContainText('Estimated assets');
    await accounts.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `e2e/.output/screens/${name}-overview.png` });
    await context.close();
  });
}
