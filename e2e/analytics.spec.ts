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
/** A day in the month `back` months ago (YYYY-MM-DD). */
const dayInMonth = (back: number, day: number) => {
  const [y, m] = today().split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 - back, day)).toISOString().slice(0, 10);
};
const monthName = (back: number) =>
  new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${dayInMonth(back, 1)}T00:00:00Z`),
  );

/** Eleven months of salary, rent, groceries and eating out, plus transfers that never count. */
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
  const savings = await apiAs<AccountDto>(account, 'POST', '/api/accounts', {
    name: 'Jago Savings',
    kind: 'savings',
    openingBalance: '0',
  });
  const post = (body: Record<string, unknown>) => apiAs(account, 'POST', '/api/transactions', body);
  for (let back = 11; back >= 1; back -= 1) {
    await post({
      type: 'income',
      accountId,
      categoryId: cat('salary'),
      amount: '15000000',
      occurredOn: dayInMonth(back, 25),
    });
    await post({
      type: 'expense',
      accountId,
      categoryId: cat('housing'),
      amount: '4500000',
      occurredOn: dayInMonth(back, 1),
    });
    await post({
      type: 'expense',
      accountId,
      categoryId: cat('groceries'),
      amount: String(2400000 + back * 10000),
      occurredOn: dayInMonth(back, 10),
    });
    await post({
      type: 'expense',
      accountId,
      categoryId: cat('eating_out'),
      amount: back % 2 ? '800000' : '1300000',
      occurredOn: dayInMonth(back, 15),
    });
    await post({
      type: 'transfer',
      accountId,
      counterAccountId: savings.id,
      amount: '2000000',
      occurredOn: dayInMonth(back, 26),
    });
  }
  await post({
    type: 'expense',
    accountId,
    categoryId: cat('housing'),
    amount: '4500000',
    occurredOn: dayInMonth(0, 1),
  });
  return account;
}

test('analytics: months, performance, comparison and top categories from real data', async ({
  page,
  supabase,
}) => {
  const account = await seed(supabase);
  await signInDirect(page, account);
  await page.goto('/app');
  await page.getByRole('link', { name: 'Analytics' }).first().click();
  await expect(page).toHaveURL(/\/app\/analytics$/);

  // The chart reads out every month by keyboard.
  const chart = page.getByRole('group', { name: /^Income and spending, last 12 months/ });
  await chart.focus();
  await expect(chart.getByRole('status')).toContainText(`${monthName(0)}, so far`);
  await page.keyboard.press('ArrowLeft');
  // Last month: 15.000.000 in; 4.500.000 + 2.410.000 + 800.000 out. The transfer isn't spending.
  await expect(chart.getByRole('status')).toContainText(monthName(1));
  await expect(chart.getByRole('status')).toContainText('Rp 15.000.000');
  await expect(chart.getByRole('status')).toContainText('Rp 7.710.000');

  await page.getByRole('radio', { name: 'Table' }).click();
  const rows = page.getByRole('table').first().getByRole('row');
  await expect(rows).toHaveCount(13);
  const lastMonth = rows.filter({ hasText: monthName(1) });
  await expect(lastMonth).toContainText('Rp 7.290.000');
  await expect(lastMonth).toContainText('49%');

  // Eleven complete months: average income 15.000.000.
  const performance = page.getByRole('region', { name: 'How you’ve done' });
  await expect(performance).toContainText('Rp 15.000.000');
  await expect(performance).toContainText('11 of 11');

  // This month so far against the same days of last month: rent in both.
  const compare = page.getByRole('region', { name: new RegExp(`^${monthName(0)} compared with`) });
  await expect(compare).toContainText('So far');
  await expect(compare.getByRole('row', { name: /Housing/ })).toContainText('Rp 4.500.000');

  // Pick last month: compared with the whole month before.
  await compare.getByRole('button', { name: /Month/ }).click();
  await page.getByRole('option', { name: monthName(1) }).click();
  await expect(page).toHaveURL(/month=\d{4}-\d{2}/);
  const previous = page.getByRole('region', {
    name: new RegExp(`^${monthName(1)} compared with ${monthName(2)}`),
  });
  await expect(previous.getByRole('row', { name: /Eating out/ })).toContainText('Rp 800.000');
  await expect(previous.getByRole('row', { name: /Eating out/ })).toContainText('Rp 1.300.000');

  const top = page.getByRole('list', { name: 'Top spending categories' });
  await expect(top.getByRole('listitem').first()).toContainText('Housing');

  // A category opens its transactions for that month.
  await previous.getByRole('link', { name: 'Groceries' }).click();
  await expect(page).toHaveURL(/\/app\/transactions\?.*category=/);
  await expect(page.getByText('Rp 2.410.000').first()).toBeVisible();

  // Six months.
  await page.goBack();
  await page.getByRole('radio', { name: '6 months' }).click();
  await expect(page).toHaveURL(/months=6/);
  await page.getByRole('radio', { name: 'Chart' }).click();
  await expect(page.getByRole('group', { name: /last 6 months/ }).first()).toBeVisible();
  await expect(page.getByRole('region', { name: 'How you’ve done' })).toContainText(
    'Over the last 5 complete months',
  );
});

test('analytics: a new user sees what will appear', async ({ page, supabase }) => {
  const account = await supabase.createAccount();
  await apiAs(account, 'POST', '/api/onboarding', defaultOnboarding);
  await signInDirect(page, account);
  await page.goto('/app/analytics');
  await expect(page.getByText('Nothing recorded in the last 12 months yet.')).toBeVisible();
  await expect(page.getByText('Averages and your best month appear after')).toBeVisible();
});

for (const [name, viewport, scheme] of [
  ['analytics-desktop-light', { width: 1280, height: 900 }, 'light'],
  ['analytics-mobile-dark', { width: 390, height: 844 }, 'dark'],
] as const) {
  test(`analytics render: ${name}`, async ({ browser, supabase }) => {
    const account = await seed(supabase);
    const context = await browser.newContext({
      baseURL: E2E.webOrigin,
      viewport,
      colorScheme: scheme,
    });
    const page = await context.newPage();
    await page.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => supabase.handle(route));
    await signInDirect(page, account);
    await page.goto('/app/analytics');
    const chart = page.getByRole('group', { name: /^Income and spending/ });
    await expect(chart).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shot(page, name);
    // Centred, clear of the phone's bottom bar.
    await chart.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const box = (await chart.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2);
    await expect(chart.getByRole('status')).toBeVisible();
    await page.screenshot({ path: `e2e/.output/screens/${name}-hover.png` });
    await context.close();
  });
}
