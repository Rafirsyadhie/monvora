import type { AccountDto, CategoryDto, TransactionDto } from '@monvora/shared';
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

/** Today in the onboarding time zone, YYYY-MM-DD. */
const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());

async function setup(supabase: { createAccount: () => Promise<Account> }) {
  const account = await supabase.createAccount();
  const onboarded = await apiAs<{ accountId: string }>(
    account,
    'POST',
    '/api/onboarding',
    defaultOnboarding,
  );
  const wallet = await apiAs<AccountDto>(account, 'POST', '/api/accounts', {
    name: 'GoPay',
    kind: 'e_wallet',
    openingBalance: '0',
  });
  const { categories } = await apiAs<{ categories: CategoryDto[] }>(
    account,
    'GET',
    '/api/categories',
  );
  const category = (key: string) => categories.find((c) => c.systemKey === key)!;
  return { account, bankId: onboarded.accountId, walletId: wallet.id, category };
}

test('transactions: add all three types, edit, filter, search, delete with undo', async ({
  page,
  supabase,
}) => {
  const { account, walletId } = await setup(supabase);
  await signInDirect(page, account);
  await page.goto('/app');
  await page.getByRole('link', { name: 'Transactions' }).click();
  await expect(page).toHaveURL(/\/app\/transactions$/);
  await expect(page.getByText('No transactions in this period')).toBeVisible();

  // Expense, after the form explains what's missing.
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'New transaction' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'New transaction' });
  await dialog.getByRole('button', { name: 'Add transaction' }).click();
  await expect(dialog.getByText('Enter an amount greater than zero.')).toBeVisible();
  await expect(dialog.getByText('Choose a category.')).toBeVisible();
  await dialog.getByLabel('Amount').fill('125.000');
  await expect(dialog.getByText('= Rp 125.000')).toBeVisible();
  await dialog.getByRole('combobox', { name: 'Category' }).fill('groc');
  await page.getByRole('option', { name: 'Groceries', exact: true }).click();
  await dialog.getByLabel('Description').fill('Weekly groceries');
  await dialog.getByRole('button', { name: 'Add transaction' }).click();
  await expect(page.getByText('Expense added.')).toBeVisible();
  await expect(dialog).toBeHidden();

  const ledger = page.getByRole('list', { name: 'Transactions' });
  const groceriesRow = ledger.getByRole('button', { name: /^Weekly groceries/ });
  await expect(groceriesRow).toContainText('−Rp 125.000');

  // Income from the sidebar entry point.
  await page.getByRole('complementary').getByRole('button', { name: 'New transaction' }).click();
  await dialog.getByRole('radio', { name: 'Income' }).click();
  await dialog.getByLabel('Amount').fill('8.500.000');
  await dialog.getByRole('combobox', { name: 'Category' }).fill('Sal');
  await page.getByRole('option', { name: 'Salary' }).click();
  await dialog.getByLabel('Description').fill('November salary');
  await dialog.getByRole('button', { name: 'Add transaction' }).click();
  await expect(page.getByText('Income added.')).toBeVisible();
  const salaryAmount = ledger
    .getByRole('button', { name: /^November salary/ })
    .getByText('+Rp 8.500.000');
  await expect(salaryAmount).toHaveClass(/text-positive/);

  // Transfer between own accounts.
  await main.getByRole('button', { name: 'New transaction' }).first().click();
  await dialog.getByRole('radio', { name: 'Transfer' }).click();
  await expect(dialog.getByText('They don’t count as income or spending.')).toBeVisible();
  await dialog.getByLabel('Amount').fill('500.000');
  await dialog.getByRole('button', { name: /To$/ }).click();
  await page.getByRole('option', { name: 'GoPay' }).click();
  await dialog.getByLabel('Description').fill('Top up GoPay');
  await dialog.getByRole('button', { name: 'Add transaction' }).click();
  await expect(page.getByText('Transfer added.')).toBeVisible();
  await expect(ledger.getByRole('button', { name: /^Top up GoPay/ })).toContainText('BCA Payroll');

  // Transfers stay out of money in / money out.
  const totals = page.getByRole('region', { name: 'Totals' });
  await expect(totals).toContainText('+Rp 8.500.000');
  await expect(totals).toContainText('−Rp 125.000');
  await expect(totals).toContainText('Rp 8.375.000');
  await expect(totals).toContainText(
    '2 transactions · 1 transfer, not counted as income or spending',
  );

  // Edit by opening the row.
  await groceriesRow.click();
  const edit = page.getByRole('dialog', { name: 'Edit transaction' });
  await expect(edit.getByLabel('Amount')).toHaveValue('125.000');
  await edit.getByLabel('Amount').fill('150.000');
  await edit.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Changes saved.')).toBeVisible();
  await expect(totals).toContainText('−Rp 150.000');

  // Type filter, kept in the URL.
  await page.getByRole('button', { name: /Type$/ }).click();
  await page.getByRole('option', { name: 'Expenses' }).click();
  await expect(page).toHaveURL(/type=expense/);
  await expect(ledger.getByRole('button', { name: /^November salary/ })).toHaveCount(0);
  await expect(groceriesRow).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).first().click();
  await expect(ledger.getByRole('button', { name: /^November salary/ })).toBeVisible();

  // Search.
  await page.getByRole('searchbox', { name: 'Search transactions' }).fill('salary');
  await expect(page).toHaveURL(/q=salary/);
  await expect(groceriesRow).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(groceriesRow).toBeVisible();

  // Nothing matches → a way back.
  await page.getByRole('searchbox', { name: 'Search transactions' }).fill('zzz-nothing');
  await expect(page.getByText('Nothing matches these filters')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByRole('searchbox', { name: 'Search transactions' })).toHaveValue('');
  await expect(groceriesRow).toBeVisible();

  // Delete, then undo.
  await page.getByRole('button', { name: 'Actions for Weekly groceries' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(page.getByText('Transaction deleted.')).toBeVisible();
  await expect(groceriesRow).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(groceriesRow).toBeVisible();

  // Balances follow: 1.000.000 + 8.500.000 − 150.000 − 500.000.
  const { accounts } = await apiAs<{ accounts: AccountDto[] }>(account, 'GET', '/api/accounts');
  expect(accounts.find((a) => a.name === 'BCA Payroll')!.balance).toBe('8850000.0000');
  expect(accounts.find((a) => a.id === walletId)!.balance).toBe('500000.0000');

  // The account page shows the transfer arriving.
  await page.goto(`/app/accounts/${walletId}`);
  const walletLedger = page.getByRole('list', { name: 'GoPay transactions' });
  await expect(walletLedger.getByRole('button', { name: /^Top up GoPay/ })).toContainText(
    '+Rp 500.000',
  );
  await expect(page.getByRole('button', { name: 'Delete' })).toBeDisabled();
});

test('transactions: archived categories keep their history; moving transactions', async ({
  page,
  supabase,
}) => {
  const { account, bankId, category } = await setup(supabase);
  const groceries = category('groceries');
  await apiAs(account, 'POST', '/api/transactions', {
    type: 'expense',
    accountId: bankId,
    categoryId: groceries.id,
    amount: '42000',
    occurredOn: today(),
    description: 'Pasar pagi',
  });
  await apiAs(account, 'POST', `/api/categories/${groceries.id}/archive`, {
    version: groceries.version,
  });

  await signInDirect(page, account);
  await page.goto('/app/transactions');
  const row = page
    .getByRole('list', { name: 'Transactions' })
    .getByRole('button', { name: /^Pasar pagi/ });
  await expect(row).toContainText('Groceries');
  await expect(row.getByText('Archived')).toBeVisible();

  // Editing keeps the archived category.
  await row.click();
  const edit = page.getByRole('dialog', { name: 'Edit transaction' });
  await expect(edit.getByRole('combobox', { name: 'Category' })).toHaveValue(
    'Groceries (archived)',
  );
  await edit.getByLabel('Description').fill('Pasar pagi, sayur');
  await edit.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Changes saved.')).toBeVisible();

  // Restore the category, then move its transactions elsewhere.
  await page.goto('/app/settings/categories');
  await page.getByRole('button', { name: /Show archived/ }).click();
  await page.getByRole('button', { name: 'Actions for Groceries' }).click();
  await page.getByRole('menuitem', { name: 'Restore' }).click();
  await expect(page.getByText('Groceries restored.')).toBeVisible();
  await page.getByRole('button', { name: 'Actions for Groceries' }).click();
  await page.getByRole('menuitem', { name: 'Move transactions…' }).click();
  const move = page.getByRole('dialog', { name: 'Move transactions from Groceries' });
  await move.getByRole('button', { name: /Move to$/ }).click();
  await page.getByRole('option', { name: 'Eating out' }).click();
  await move.getByRole('button', { name: 'Move transactions' }).click();
  await expect(page.getByText('Moved 1 transaction.')).toBeVisible();

  await page.goto('/app/transactions');
  await expect(
    page
      .getByRole('list', { name: 'Transactions' })
      .getByRole('button', { name: /^Pasar pagi, sayur/ }),
  ).toContainText('Eating out');

  // Duplicate prefills everything but the date.
  await page.getByRole('button', { name: 'Actions for Pasar pagi, sayur' }).click();
  await page.getByRole('menuitem', { name: 'Duplicate' }).click();
  const copy = page.getByRole('dialog', { name: 'New transaction' });
  await expect(copy.getByLabel('Amount')).toHaveValue('42.000');
  await expect(copy.getByRole('combobox', { name: 'Category' })).toHaveValue('Eating out');
  await copy.getByRole('button', { name: 'Add transaction' }).click();
  await expect(page.getByText('Expense added.')).toBeVisible();
  await expect(
    page
      .getByRole('list', { name: 'Transactions' })
      .getByRole('button', { name: /^Pasar pagi, sayur/ }),
  ).toHaveCount(2);
});

test('transactions: a stale edit is refused with a clear message', async ({ page, supabase }) => {
  const { account, bankId, category } = await setup(supabase);
  const t = await apiAs<TransactionDto>(account, 'POST', '/api/transactions', {
    type: 'expense',
    accountId: bankId,
    categoryId: category('transport').id,
    amount: '25000',
    occurredOn: today(),
    description: 'Ojek',
  });
  await signInDirect(page, account);
  await page.goto('/app/transactions');
  await page
    .getByRole('list', { name: 'Transactions' })
    .getByRole('button', { name: /^Ojek/ })
    .click();
  const edit = page.getByRole('dialog', { name: 'Edit transaction' });
  await expect(edit.getByLabel('Amount')).toHaveValue('25.000');

  // Someone (another tab) changes it meanwhile.
  await apiAs(account, 'PUT', `/api/transactions/${t.id}`, {
    type: 'expense',
    accountId: bankId,
    categoryId: category('transport').id,
    amount: '27000',
    occurredOn: today(),
    description: 'Ojek',
    version: 1,
  });
  await edit.getByLabel('Amount').fill('30.000');
  await edit.getByRole('button', { name: 'Save changes' }).click();
  await expect(edit.getByText('Couldn’t save the transaction')).toBeVisible();
  await expect(
    edit.getByText('This transaction changed since you opened it.', { exact: false }),
  ).toBeVisible();
});

test('transactions: pages beyond the first load on request', async ({ page, supabase }) => {
  const { account, bankId, category } = await setup(supabase);
  const eatingOut = category('eating_out').id;
  for (let batch = 0; batch < 6; batch += 1) {
    await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        apiAs(account, 'POST', '/api/transactions', {
          type: 'expense',
          accountId: bankId,
          categoryId: eatingOut,
          amount: String(10000 + batch * 10 + i),
          occurredOn: today(),
          description: `Meal ${batch * 10 + i + 1}`,
        }),
      ),
    );
  }
  await signInDirect(page, account);
  await page.goto('/app/transactions');
  const ledger = page.getByRole('list', { name: 'Transactions' });
  await expect(page.getByText('Showing 50 of 60')).toBeVisible();
  await expect(ledger.getByRole('listitem').filter({ hasText: /^Meal/ })).toHaveCount(50);
  await page.getByRole('button', { name: 'Show more' }).click();
  await expect(page.getByText('Showing 60 of 60')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show more' })).toHaveCount(0);

  // Largest first: a flat list with dates on each row.
  await page.getByRole('button', { name: /Sort$/ }).click();
  await page.getByRole('option', { name: 'Largest first' }).click();
  await expect(ledger.getByRole('button').first()).toContainText('Meal 60');
  await expect(ledger.getByRole('button').first()).toContainText('Today');
});

for (const [name, viewport, scheme] of [
  ['transactions-desktop-light', { width: 1280, height: 860 }, 'light'],
  ['transactions-mobile-dark', { width: 390, height: 844 }, 'dark'],
] as const) {
  test(`transactions render: ${name}`, async ({ browser, supabase }) => {
    const { account, bankId, walletId, category } = await setup(supabase);
    const day = today();
    for (const body of [
      {
        type: 'income',
        accountId: bankId,
        categoryId: category('salary').id,
        amount: '12450000',
        description: 'November salary',
      },
      {
        type: 'expense',
        accountId: bankId,
        categoryId: category('housing').id,
        amount: '3500000',
        description: 'Rent',
      },
      {
        type: 'expense',
        accountId: walletId,
        categoryId: category('eating_out').id,
        amount: '86500',
        description: 'Lunch with the team',
      },
      {
        type: 'transfer',
        accountId: bankId,
        counterAccountId: walletId,
        amount: '500000',
        description: 'Top up GoPay',
      },
      {
        type: 'expense',
        accountId: bankId,
        categoryId: category('groceries').id,
        amount: '412750.5',
        description: '',
      },
    ]) {
      await apiAs(account, 'POST', '/api/transactions', { ...body, occurredOn: day });
    }
    const context = await browser.newContext({
      baseURL: E2E.webOrigin,
      viewport,
      colorScheme: scheme,
    });
    const page = await context.newPage();
    await page.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => supabase.handle(route));
    await signInDirect(page, account);
    await page.goto('/app/transactions');
    await expect(page.getByRole('button', { name: /^Lunch with the team/ })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shot(page, name);

    // The form, as a sheet on phones.
    if (viewport.width < 600) {
      await page.getByRole('button', { name: 'New transaction' }).first().click();
    } else {
      await page.getByRole('main').getByRole('button', { name: 'New transaction' }).click();
    }
    await expect(page.getByRole('dialog', { name: 'New transaction' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shot(page, `${name}-form`);
    await context.close();
  });
}
