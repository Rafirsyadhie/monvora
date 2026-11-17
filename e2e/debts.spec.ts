import type { AccountDto } from '@monvora/shared';
import { E2E } from './support/constants';
import {
  type Account,
  apiAs,
  defaultOnboarding,
  expect,
  expectNoHorizontalOverflow,
  rowOf,
  shot,
  signInDirect,
  test,
} from './support/fixtures';

async function setup(supabase: { createAccount: () => Promise<Account> }) {
  const account = await supabase.createAccount();
  await apiAs(account, 'POST', '/api/onboarding', defaultOnboarding);
  const loan = await apiAs<AccountDto>(account, 'POST', '/api/accounts', {
    name: 'KTA loan',
    kind: 'loan',
    openingBalance: '-20000000',
  });
  return { account, loan };
}

test('debts: add details, record a payment with interest, try another payment, delete it', async ({
  page,
  supabase,
}) => {
  const { account, loan } = await setup(supabase);
  await signInDirect(page, account);
  await page.goto('/app');
  await page.getByRole('link', { name: 'Debts' }).click();
  const row = rowOf(page, 'KTA loan');
  await expect(row).toContainText('Rp 20.000.000');
  await expect(row).toContainText('Add the details from your statement');

  await row.getByRole('link').click();
  await expect(page.getByText('Add the details from your statement')).toBeVisible();
  await page.getByRole('button', { name: 'Add details' }).click();
  const terms = page.getByRole('dialog', { name: 'Add debt details' });
  await terms.getByLabel('Lender').fill('Bank Mandiri');
  await terms.getByLabel('Interest rate (% a year)').fill('12');
  await terms.getByLabel('Minimum payment').fill('1.000.000');
  await terms.getByLabel('Due day of the month').fill('25');
  await terms.getByLabel('Original amount').fill('24.000.000');
  await terms.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByText('Debt details saved.')).toBeVisible();
  await expect(page.getByText('12% a year')).toBeVisible();
  await expect(
    page.getByText(/Rp\s4\.000\.000\s+of\s+Rp\s24\.000\.000\s+repaid \(17%\)/),
  ).toBeVisible();
  const payoff = page.getByRole('region', { name: 'When it’s repaid' });
  await expect(payoff).toContainText('paid off in 23 months');

  // A payment: the total leaves the bank, interest and fees count as spending.
  await page.getByRole('button', { name: 'Record payment' }).click();
  const pay = page.getByRole('dialog', { name: 'Record a payment to KTA loan' });
  await expect(pay.getByLabel('Total paid')).toHaveValue('1.000.000');
  await pay.getByLabel('Of which interest').fill('200.000');
  await pay.getByLabel('Of which fees').fill('10.000');
  await pay.getByRole('button', { name: 'Record payment' }).click();
  await expect(page.getByText('Payment recorded.')).toBeVisible();
  const owed = page.getByRole('region', { name: 'What you owe' });
  await expect(owed).toContainText('Rp 19.210.000');
  const history = page.getByRole('list', { name: 'Payment history' });
  await expect(history).toContainText('principal Rp 790.000');
  await expect(history).toContainText('interest Rp 200.000');

  // What if I paid more, or too little?
  await payoff.getByLabel('Try another monthly payment').fill('2.000.000');
  await payoff.getByRole('button', { name: 'Estimate' }).click();
  await expect(page).toHaveURL(/payment=2000000/);
  await expect(payoff).toContainText(/At Rp\s2\.000\.000 a month, paid off in \d+ months/);
  await payoff.getByLabel('Try another monthly payment').fill('150.000');
  await payoff.getByRole('button', { name: 'Estimate' }).click();
  await expect(payoff).toContainText('doesn’t cover the monthly interest');
  await payoff.getByRole('button', { name: 'Back to minimum' }).click();
  await expect(page).not.toHaveURL(/payment=/);

  // The interest shows in the ledger as spending.
  await page.goto('/app/transactions');
  await expect(
    page
      .getByRole('list', { name: 'Transactions' })
      .getByRole('button', { name: /^Interest · KTA loan/ }),
  ).toContainText('−Rp 200.000');

  // Deleting the payment removes its transactions.
  await page.goto(`/app/debts/${loan.id}`);
  await history.getByRole('button', { name: /^Delete payment/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete payment' }).click();
  await expect(page.getByText('Payment deleted.')).toBeVisible();
  await expect(owed).toContainText('Rp 20.000.000');

  // The account page links to its debt view.
  await page.goto(`/app/accounts/${loan.id}`);
  await page.getByRole('link', { name: 'Debt details and payments' }).click();
  await expect(page).toHaveURL(new RegExp(`/app/debts/${loan.id}$`));
});

test('debts: empty state points to adding a card or loan', async ({ page, supabase }) => {
  const account = await supabase.createAccount();
  await apiAs(account, 'POST', '/api/onboarding', defaultOnboarding);
  await signInDirect(page, account);
  await page.goto('/app/debts');
  await expect(page.getByText('No debts tracked')).toBeVisible();
  await page.getByRole('link', { name: 'Add a card or loan' }).click();
  await expect(page).toHaveURL(/\/app\/accounts$/);
});

for (const [name, viewport, scheme] of [
  ['debts-desktop-light', { width: 1280, height: 900 }, 'light'],
  ['debts-mobile-dark', { width: 390, height: 844 }, 'dark'],
] as const) {
  test(`debts render: ${name}`, async ({ browser, supabase }) => {
    const { account, loan } = await setup(supabase);
    const card = await apiAs<AccountDto>(account, 'POST', '/api/accounts', {
      name: 'BNI Visa',
      kind: 'credit_card',
      openingBalance: '-4250000',
    });
    await apiAs<AccountDto>(account, 'POST', '/api/accounts', {
      name: 'Kredivo',
      kind: 'paylater',
      openingBalance: '-850000',
    });
    await apiAs(account, 'PUT', `/api/debts/${loan.id}/terms`, {
      lender: 'Bank Mandiri',
      interestRate: '12',
      minimumPayment: '1000000',
      dueDay: 25,
      originalAmount: '24000000',
    });
    await apiAs(account, 'PUT', `/api/debts/${card.id}/terms`, {
      interestRate: '21',
      minimumPayment: '425000',
      dueDay: 5,
    });
    const context = await browser.newContext({
      baseURL: E2E.webOrigin,
      viewport,
      colorScheme: scheme,
    });
    const page = await context.newPage();
    await page.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => supabase.handle(route));
    await signInDirect(page, account);
    await page.goto('/app/debts');
    await expect(page.getByRole('link', { name: 'KTA loan', exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shot(page, name);
    await page.goto(`/app/debts/${loan.id}`);
    await expect(page.getByRole('region', { name: 'When it’s repaid' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shot(page, `${name}-detail`);
    await context.close();
  });
}
