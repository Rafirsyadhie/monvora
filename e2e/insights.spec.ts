import type { CategoryDto } from '@monvora/shared';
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
const daysAgo = (n: number) => {
  const d = new Date(`${today()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};
const monthName = (back: number) =>
  new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${dayInMonth(back, 1)}T00:00:00Z`),
  );

/** Four steady months, then one with a trip; a monthly Spotify; a big dinner this week. */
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
  const spend = (key: string, amount: string, occurredOn: string, description: string) =>
    apiAs(account, 'POST', '/api/transactions', {
      type: 'expense',
      accountId,
      categoryId: cat(key),
      amount,
      occurredOn,
      description,
    });
  for (let back = 4; back >= 1; back -= 1) {
    await apiAs(account, 'POST', '/api/transactions', {
      type: 'income',
      accountId,
      categoryId: cat('salary'),
      amount: '15000000',
      occurredOn: dayInMonth(back, 25),
      description: 'Salary',
    });
    await spend('housing', '4500000', dayInMonth(back, 1), 'Rent');
    await spend('groceries', '1000000', dayInMonth(back, 8), 'Groceries');
    await spend('groceries', '1000000', dayInMonth(back, 18), 'Groceries');
    await spend('eating_out', '500000', dayInMonth(back, 10), 'Dinner');
    await spend('eating_out', '500000', dayInMonth(back, 20), 'Dinner');
    if (back <= 3) await spend('subscriptions', '54990', dayInMonth(back, 5), 'Spotify');
  }
  await spend('travel', '3000000', dayInMonth(1, 12), 'Bali trip');
  await spend('eating_out', '2000000', daysAgo(2), 'Anniversary dinner');
  return account;
}

test('insights: explainable findings, on the Overview and their own page', async ({
  page,
  supabase,
}) => {
  const account = await seed(supabase);
  await signInDirect(page, account);
  await page.goto('/app');
  const summary = page.getByRole('region', { name: 'Insights' });
  // One line per insight on the Overview; the title opens the full working.
  await expect(summary.getByRole('listitem').first()).toContainText(
    `You spent 40% more in ${monthName(1)}`,
  );
  await expect(
    summary.getByRole('link', { name: `You spent 40% more in ${monthName(1)}` }),
  ).toHaveAttribute('href', '/app/insights');
  await summary.getByRole('link', { name: 'All insights' }).click();
  await expect(page).toHaveURL(/\/app\/insights$/);

  const list = page.getByRole('list', { name: 'Insights' });
  const spending = list.getByRole('article', { name: `You spent 40% more in ${monthName(1)}` });
  await expect(spending).toContainText('Needs attention');
  await spending.getByText('How this was worked out').click();
  await expect(spending).toContainText('Average of the 3 months before');
  await expect(spending).toContainText('Rp 7.536.660');
  await expect(spending).toContainText('Rp 10.554.990');
  await expect(spending).toContainText(/Based on \d+ entries/);

  const dinner = list.getByRole('article', {
    name: /Anniversary dinner was 4× your usual Eating out spend/,
  });
  await expect(dinner).toContainText('Worth knowing');
  const spotify = list.getByRole('article', { name: 'Spotify looks like a monthly payment' });
  await expect(spotify.getByRole('link', { name: 'Set up as recurring' })).toBeVisible();
  await expect(
    list.getByRole('article', { name: 'Rent looks like a monthly payment' }),
  ).toBeVisible();
  await expect(list.getByRole('article', { name: /Groceries looks like/ })).toHaveCount(0);

  await spending.getByRole('link', { name: 'See the transactions' }).click();
  await expect(page).toHaveURL(/\/app\/transactions\?.*type=expense/);
  await expect(page.getByText('Bali trip')).toBeVisible();
});

test('insights: a new user is told what history the rules need', async ({ page, supabase }) => {
  const account = await supabase.createAccount();
  await apiAs(account, 'POST', '/api/onboarding', defaultOnboarding);
  await signInDirect(page, account);
  await page.goto('/app/insights');
  await expect(page.getByText('More insights come with more history')).toBeVisible();
  await expect(page.getByText('You have 0 months so far.')).toBeVisible();
  await page.goto('/app');
  await expect(page.getByRole('region', { name: 'Insights' })).toHaveCount(0);
});

for (const [name, viewport, scheme] of [
  ['insights-desktop-light', { width: 1280, height: 900 }, 'light'],
  ['insights-mobile-dark', { width: 390, height: 844 }, 'dark'],
] as const) {
  test(`insights render: ${name}`, async ({ browser, supabase }) => {
    const account = await seed(supabase);
    const context = await browser.newContext({
      baseURL: E2E.webOrigin,
      viewport,
      colorScheme: scheme,
    });
    const page = await context.newPage();
    await page.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => supabase.handle(route));
    await signInDirect(page, account);
    await page.goto('/app/insights');
    const first = page.getByRole('list', { name: 'Insights' }).getByRole('article').first();
    await first.getByText('How this was worked out').click();
    await expectNoHorizontalOverflow(page);
    await shot(page, name);
    await page.goto('/app');
    await expect(page.getByRole('region', { name: 'Insights' })).toBeVisible();
    await shot(page, `${name}-overview`);
    await context.close();
  });
}
