import type { AccountDto, CategoryDto } from '@monvora/shared';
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
const dayInMonth = (back: number, day: number) => {
  const [y, m] = today().split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 - back, day)).toISOString().slice(0, 10);
};
const monthName = (back: number) =>
  new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${dayInMonth(back, 1)}T00:00:00Z`),
  );

async function seed(supabase: { createAccount: () => Promise<Account> }) {
  const account = await supabase.createAccount();
  const { accountId } = await apiAs<{ accountId: string }>(
    account,
    'POST',
    '/api/onboarding',
    defaultOnboarding,
  );
  await apiAs(account, 'PATCH', `/api/accounts/${accountId}`, {
    openingDate: dayInMonth(6, 1),
    version: 1,
  });
  const { categories } = await apiAs<{ categories: CategoryDto[] }>(
    account,
    'GET',
    '/api/categories',
  );
  const cat = (key: string) => categories.find((c) => c.systemKey === key)!.id;
  const card = await apiAs<AccountDto>(account, 'POST', '/api/accounts', {
    name: 'BNI Card',
    kind: 'credit_card',
    openingBalance: '-5000000',
    openingDate: dayInMonth(6, 1),
  });
  const post = (body: Record<string, unknown>) => apiAs(account, 'POST', '/api/transactions', body);
  for (let back = 5; back >= 1; back -= 1) {
    await post({
      type: 'income',
      accountId,
      categoryId: cat('salary'),
      amount: '15000000',
      occurredOn: dayInMonth(back, 25),
      description: 'Salary',
    });
    await post({
      type: 'expense',
      accountId,
      categoryId: cat('housing'),
      amount: '4500000',
      occurredOn: dayInMonth(back, 1),
      description: 'Rent',
    });
    await post({
      type: 'expense',
      accountId,
      categoryId: cat('groceries'),
      amount: '2400000',
      occurredOn: dayInMonth(back, 10),
      description: 'Groceries',
    });
  }
  await post({
    type: 'expense',
    accountId,
    categoryId: cat('housing'),
    amount: '4500000',
    occurredOn: dayInMonth(0, 1),
    description: 'Rent',
  });
  await apiAs(account, 'POST', `/api/debts/${card.id}/payments`, {
    fromAccountId: accountId,
    total: '1000000',
    interest: '100000',
    paidOn: dayInMonth(1, 20),
  });
  await apiAs(account, 'POST', '/api/goals', {
    name: 'Laptop',
    targetAmount: '10000000',
    initialAmount: '2500000',
  });
  await apiAs(account, 'POST', '/api/budgets', {
    name: 'Groceries',
    period: 'month',
    categoryIds: [cat('groceries')],
    amount: '3000000',
  });
  return account;
}

test('reports: monthly and yearly statements, printable', async ({ page, supabase }) => {
  const account = await seed(supabase);
  await signInDirect(page, account);
  await page.goto('/app');
  await page.getByRole('link', { name: 'Reports' }).first().click();
  await expect(page).toHaveURL(/\/app\/reports$/);
  const report = page.getByRole('article', { name: `Monthly report · ${monthName(0)}` });
  await expect(report).toBeVisible();
  await expect(report).toContainText('still running');

  // Last month: a full month with its debt payment split.
  await page.getByRole('button', { name: /Month/ }).click();
  await page.getByRole('option', { name: monthName(1) }).click();
  const last = page.getByRole('article', { name: `Monthly report · ${monthName(1)}` });
  const summary = last.getByRole('region', { name: 'Summary' });
  await expect(summary.getByRole('row', { name: /Income/ })).toContainText('Rp 15.000.000');
  // 4.500.000 rent + 2.400.000 groceries + 100.000 card interest.
  await expect(summary.getByRole('row', { name: /Spending/ })).toContainText('Rp 7.000.000');
  await expect(
    last.getByRole('region', { name: 'Debts' }).getByRole('row', { name: /BNI Card/ }),
  ).toContainText('Rp 900.000');
  await expect(last.getByRole('region', { name: 'Spending by category' })).toContainText(
    'Interest',
  );
  // The budget started this month, so last month's report has none.
  await expect(last.getByRole('region', { name: 'Budgets' })).toHaveCount(0);
  await expect(
    last.getByRole('region', { name: 'Largest expenses' }).getByRole('row').nth(1),
  ).toContainText('Rent');

  // A year, month by month.
  await page.getByRole('radio', { name: 'Yearly' }).click();
  const year = page.getByRole('article', { name: `Annual report · ${today().slice(0, 4)}` });
  await expect(year.getByRole('region', { name: 'Month by month' }).getByRole('row')).toHaveCount(
    13,
  );

  // The button opens the browser's print dialog (where "Save as PDF" lives).
  await page.evaluate(() => {
    (window as unknown as { printed: number }).printed = 0;
    window.print = () => {
      (window as unknown as { printed: number }).printed += 1;
    };
  });
  await page.getByRole('button', { name: 'Print or save as PDF' }).click();
  expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);

  // In print, only the report shows.
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
  await expect(page.getByRole('radio', { name: 'Yearly' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Print or save as PDF' })).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Reports', level: 1 })).toBeHidden();
  await expect(year).toBeVisible();
});

test('reports: prints on white paper in dark mode, as a real PDF', async ({
  browser,
  supabase,
}) => {
  const account = await seed(supabase);
  const context = await browser.newContext({
    baseURL: E2E.webOrigin,
    colorScheme: 'dark',
    viewport: { width: 1280, height: 900 },
  });
  const page = await context.newPage();
  await page.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => supabase.handle(route));
  await signInDirect(page, account);
  await page.goto(`/app/reports?month=${dayInMonth(1, 1).slice(0, 7)}`);
  await expect(page.getByRole('article', { name: /Monthly report/ })).toContainText(
    'Largest expenses',
  );
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
  const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(background).toBe('rgb(255, 255, 255)');
  const pdf = await page.pdf({
    path: 'e2e/.output/screens/report-month.pdf',
    format: 'A4',
    printBackground: true,
    preferCSSPageSize: true,
  });
  expect(pdf.byteLength).toBeGreaterThan(20000);
  await context.close();
});

for (const [name, viewport, scheme] of [
  ['reports-desktop-light', { width: 1280, height: 900 }, 'light'],
  ['reports-mobile-dark', { width: 390, height: 844 }, 'dark'],
] as const) {
  test(`reports render: ${name}`, async ({ browser, supabase }) => {
    const account = await seed(supabase);
    const context = await browser.newContext({
      baseURL: E2E.webOrigin,
      viewport,
      colorScheme: scheme,
    });
    const page = await context.newPage();
    await page.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => supabase.handle(route));
    await signInDirect(page, account);
    await page.goto(`/app/reports?month=${dayInMonth(1, 1).slice(0, 7)}`);
    await expect(page.getByRole('article', { name: /Monthly report/ })).toContainText(
      'Largest expenses',
    );
    await expectNoHorizontalOverflow(page);
    await shot(page, name);
    await context.close();
  });
}
