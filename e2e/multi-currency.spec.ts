import type { AccountDto, CategoryDto } from '@monvora/shared';
import { E2E } from './support/constants';
import {
  apiAs,
  defaultOnboarding,
  expect,
  expectNoHorizontalOverflow,
  setRatesFailing,
  shot,
  signInDirect,
  test,
} from './support/fixtures';

// The e2e API uses a fake ECB source: 1 USD = Rp 16.000 on every publication day.

test('multi-currency: a USD account, converted spending, and a cross-currency transfer', async ({
  page,
  supabase,
}) => {
  const account = await supabase.createAccount();
  await apiAs(account, 'POST', '/api/onboarding', defaultOnboarding);
  await signInDirect(page, account);
  await page.goto('/app/accounts');

  // A USD account; the currency is chosen once, at creation.
  await page.getByRole('button', { name: 'New account' }).click();
  const dialog = page.getByRole('dialog', { name: 'New account' });
  await dialog.getByLabel('Name').fill('Wise USD');
  await dialog.getByRole('button', { name: /Currency$/ }).click();
  await page.getByRole('option', { name: 'USD · US Dollar' }).click();
  await expect(
    dialog.getByText('Totals convert it to IDR at the ECB reference rate.'),
  ).toBeVisible();
  await dialog.getByLabel('Opening balance').fill('50');
  await expect(dialog.getByText('= US$50,00')).toBeVisible();
  await dialog.getByRole('button', { name: 'Add account' }).click();
  await expect(page.getByText('Wise USD added.')).toBeVisible();

  const row = page.getByRole('link', { name: /Wise USD/ });
  await expect(row).toContainText('US$50,00');
  await expect(row).toContainText('≈ Rp 800.000');
  const summary = page.locator('dl').first();
  await expect(summary).toContainText('Rp 1.800.000');
  // The note sits right under the figures, in the same block.
  await expect(summary.locator('xpath=..')).toContainText(
    'Other currencies converted at ECB reference rates of',
  );
  await shot(page, 'multi-currency-accounts-desktop');

  // Spending in USD: entered in dollars, saved with its rupiah value.
  await page.goto('/app/transactions');
  await page.getByRole('main').getByRole('button', { name: 'New transaction' }).first().click();
  const form = page.getByRole('dialog', { name: 'New transaction' });
  await form.getByRole('button', { name: /Account$/ }).click();
  await page.getByRole('option', { name: 'Wise USD' }).click();
  await expect(
    form.getByText(/Saved in IDR at 1 USD = Rp\s16\.000 · ECB reference rate,/),
  ).toBeVisible();
  await form.getByLabel('Amount', { exact: true }).fill('12,99');
  await expect(form.getByText('= US$12,99')).toBeVisible();
  await form.getByRole('combobox', { name: 'Category' }).fill('Bills');
  await page.getByRole('option', { name: 'Bills & subscriptions' }).click();
  await form.getByLabel('Description').fill('Netflix');
  await form.getByRole('button', { name: 'Add transaction' }).click();
  await expect(page.getByText('Expense added.')).toBeVisible();
  const netflix = page
    .getByRole('list', { name: 'Transactions' })
    .getByRole('button', { name: /^Netflix/ });
  await expect(netflix).toContainText('−US$12,99');
  await expect(netflix).toContainText('≈ Rp 207.840');
  // Totals are in rupiah.
  await expect(page.getByRole('region', { name: 'Totals' })).toContainText('−Rp 207.840');

  // A transfer from rupiah to dollars records what actually arrived.
  await page.getByRole('main').getByRole('button', { name: 'New transaction' }).first().click();
  await form.getByRole('radio', { name: 'Transfer' }).click();
  await form.getByRole('button', { name: /To$/ }).click();
  await page.getByRole('option', { name: 'Wise USD' }).click();
  await expect(form.getByLabel('Amount received')).toBeVisible();
  await expect(form.getByText(/For reference: 1 IDR = US\$0,0000625/)).toBeVisible();
  await form.getByLabel('Amount', { exact: true }).fill('1.000.000');
  await form.getByLabel('Description').fill('Top up Wise');
  await form.getByRole('button', { name: 'Add transaction' }).click();
  await expect(form.getByText('Enter the amount received in USD.')).toBeVisible();
  await form.getByLabel('Amount received').fill('61,75');
  await form.getByRole('button', { name: 'Add transaction' }).click();
  await expect(page.getByText('Transfer added.')).toBeVisible();

  // The USD account: 50 − 12,99 + 61,75 = US$98,76, about Rp 1.580.160 today.
  const { accounts } = await apiAs<{ accounts: AccountDto[] }>(account, 'GET', '/api/accounts');
  const wise = accounts.find((a) => a.name === 'Wise USD')!;
  expect(wise).toMatchObject({ balance: '98.7600', baseBalance: '1580160.0000' });
  await page.goto(`/app/accounts/${wise.id}`);
  await expect(page.getByText('US$98,76').first()).toBeVisible();
  await expect(page.getByText('Rp 1.580.160')).toBeVisible();
  await expect(page.getByText(/1 USD = Rp\s16\.000 · ECB reference rate,/)).toBeVisible();
  await expect(
    page
      .getByRole('list', { name: 'Wise USD transactions' })
      .getByRole('button', { name: /^Top up Wise/ }),
  ).toContainText('+US$61,75');
});

test('multi-currency: saved without a rate while rates are down, converted later', async ({
  page,
  supabase,
}) => {
  const account = await supabase.createAccount();
  await apiAs(account, 'POST', '/api/onboarding', defaultOnboarding);
  const wise = await apiAs<AccountDto>(account, 'POST', '/api/accounts', {
    name: 'Wise USD',
    kind: 'bank',
    currency: 'USD',
  });
  const { categories } = await apiAs<{ categories: CategoryDto[] }>(
    account,
    'GET',
    '/api/categories',
  );
  const travel = categories.find((c) => c.systemKey === 'travel')!;
  await setRatesFailing(true);
  try {
    // A date no other test has asked about, so nothing is cached for it.
    await apiAs(account, 'POST', '/api/transactions', {
      type: 'expense',
      accountId: wise.id,
      categoryId: travel.id,
      amount: '40',
      occurredOn: '2026-09-07',
      description: 'Airport taxi',
    });
  } finally {
    await setRatesFailing(false);
  }

  await signInDirect(page, account);
  await page.goto('/app/transactions?period=all');
  const taxi = page
    .getByRole('list', { name: 'Transactions' })
    .getByRole('button', { name: /^Airport taxi/ });
  await expect(taxi).toContainText('No rate yet');
  const totals = page.getByRole('region', { name: 'Totals' });
  await expect(totals).toContainText('1 without an exchange rate yet, left out of totals');
  await expect(totals).toContainText('Money outRp 0');

  await totals.getByRole('button', { name: 'Convert now' }).click();
  await expect(page.getByText('Converted 1 transaction.')).toBeVisible();
  await expect(taxi).toContainText('≈ Rp 640.000');
  await expect(totals).toContainText('−Rp 640.000');
  await expect(totals.getByRole('button', { name: 'Convert now' })).toHaveCount(0);
});

test('multi-currency render: transaction form on a phone, dark', async ({ browser, supabase }) => {
  const account = await supabase.createAccount();
  await apiAs(account, 'POST', '/api/onboarding', defaultOnboarding);
  await apiAs(account, 'POST', '/api/accounts', {
    name: 'Wise USD',
    kind: 'bank',
    currency: 'USD',
  });
  const context = await browser.newContext({
    baseURL: E2E.webOrigin,
    viewport: { width: 390, height: 844 },
    colorScheme: 'dark',
  });
  const page = await context.newPage();
  await page.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => supabase.handle(route));
  await signInDirect(page, account);
  await page.goto('/app/transactions');
  await page.getByRole('button', { name: 'New transaction' }).first().click();
  const form = page.getByRole('dialog', { name: 'New transaction' });
  await form.getByRole('radio', { name: 'Transfer' }).click();
  await form.getByRole('button', { name: /To$/ }).click();
  await page.getByRole('option', { name: 'Wise USD' }).click();
  await expect(form.getByLabel('Amount received')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await shot(page, 'multi-currency-transfer-mobile-dark');
  await context.close();
});
