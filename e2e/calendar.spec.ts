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
const plusDays = (n: number) => {
  const d = new Date(`${today()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const monthLabel = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${iso.slice(0, 7)}-01T00:00:00Z`),
  );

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
  const post = (path: string, body: Record<string, unknown>) => apiAs(account, 'POST', path, body);
  await post('/api/transactions', {
    type: 'income',
    accountId,
    categoryId: cat('salary'),
    amount: '10000000',
    occurredOn: today(),
    description: 'Salary',
  });
  await post('/api/transactions', {
    type: 'expense',
    accountId,
    categoryId: cat('groceries'),
    amount: '500000',
    occurredOn: today(),
    description: 'Groceries',
  });
  await post('/api/recurring', {
    type: 'expense',
    accountId,
    categoryId: cat('subscriptions'),
    amount: '186000',
    description: 'Netflix',
    frequency: 'monthly',
    startDate: plusDays(3),
  });
  await post('/api/recurring', {
    type: 'expense',
    accountId,
    categoryId: cat('eating_out'),
    amount: '150000',
    description: 'Team lunch',
    frequency: 'weekly',
    startDate: plusDays(-7),
    confirmFirst: true,
  });
  const card = await apiAs<AccountDto>(account, 'POST', '/api/accounts', {
    name: 'BNI Card',
    kind: 'credit_card',
    openingBalance: '-5000000',
  });
  await apiAs(account, 'PUT', `/api/debts/${card.id}/terms`, {
    dueDay: Number(plusDays(5).slice(8)),
    minimumPayment: '500000',
  });
  await post('/api/goals', {
    name: 'Laptop',
    targetAmount: '10000000',
    targetDate: plusDays(10),
    initialAmount: '2500000',
  });
  return account;
}

test('calendar: a month of transactions, schedules, due dates and deadlines', async ({
  page,
  supabase,
}) => {
  const account = await seed(supabase);
  await signInDirect(page, account);
  await page.goto('/app');
  await page.getByRole('link', { name: 'Calendar' }).first().click();
  await expect(page).toHaveURL(/\/app\/calendar$/);
  await expect(
    page.getByRole('heading', { name: monthLabel(today()), level: 2, exact: true }),
  ).toBeVisible();

  // Today is selected: what happened today.
  const dayPanel = page.getByRole('region', { name: /Today/ });
  const list = page.getByRole('list', { name: 'This day' });
  await expect(list.getByRole('link', { name: /Salary/ })).toContainText('+Rp 10.000.000');
  await expect(list.getByRole('link', { name: /Groceries/ })).toContainText('Rp 500.000');
  await expect(list.getByRole('link', { name: /Team lunch/ })).toContainText('Needs confirmation');
  await expect(dayPanel).toBeVisible();

  // Coming up: held dates first, then scheduled, due and deadline events.
  const upcoming = page.getByRole('region', { name: 'Coming up' });
  await expect(upcoming).toContainText('overdue');
  await expect(upcoming.getByRole('link', { name: /Netflix/ }).first()).toContainText('Scheduled');
  await expect(upcoming.getByRole('link', { name: /BNI Card payment due/ })).toContainText(
    'Rp 500.000',
  );
  await expect(upcoming.getByRole('link', { name: /Laptop target date/ })).toContainText(
    '25% set aside',
  );

  // Arrow keys move between days.
  const selected = page.getByRole('button', { pressed: true });
  await selected.focus();
  const firstOfMonth = today().endsWith('-01');
  await page.keyboard.press(firstOfMonth ? 'ArrowRight' : 'ArrowLeft');
  await expect(page).toHaveURL(new RegExp(`day=${plusDays(firstOfMonth ? 1 : -1)}`));
  await expect(page.getByRole('button', { pressed: true })).toBeFocused();

  // Another month, then back to today.
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(
    page.getByRole('heading', { name: monthLabel(plusDays(32)), level: 2, exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Today' }).click();
  await expect(
    page.getByRole('heading', { name: monthLabel(today()), level: 2, exact: true }),
  ).toBeVisible();

  // An event opens where it can be acted on.
  await upcoming.getByRole('link', { name: /BNI Card payment due/ }).click();
  await expect(page).toHaveURL(/\/app\/debts\//);
});

for (const [name, viewport, scheme] of [
  ['calendar-desktop-light', { width: 1280, height: 900 }, 'light'],
  ['calendar-mobile-dark', { width: 390, height: 844 }, 'dark'],
] as const) {
  test(`calendar render: ${name}`, async ({ browser, supabase }) => {
    const account = await seed(supabase);
    const context = await browser.newContext({
      baseURL: E2E.webOrigin,
      viewport,
      colorScheme: scheme,
    });
    const page = await context.newPage();
    await page.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => supabase.handle(route));
    await signInDirect(page, account);
    await page.goto('/app/calendar');
    await expect(page.getByRole('region', { name: 'Coming up' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shot(page, name);
    await context.close();
  });
}
