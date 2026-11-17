import type { AccountsSummary, GoalDetail } from '@monvora/shared';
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
  // Rp 1.000.000 in BCA from onboarding, plus savings.
  await apiAs(account, 'POST', '/api/accounts', {
    name: 'Jago Savings',
    kind: 'savings',
    openingBalance: '9000000',
  });
  return account;
}

test('goals: create, set aside, reach, take out and undo; balances never change', async ({
  page,
  supabase,
}) => {
  const account = await setup(supabase);
  const before = (await apiAs<{ summary: AccountsSummary }>(account, 'GET', '/api/accounts'))
    .summary;
  await signInDirect(page, account);
  await page.goto('/app');
  await page.getByRole('link', { name: 'Goals' }).first().click();
  await expect(page.getByText('No goals yet')).toBeVisible();

  await page.getByRole('button', { name: 'Create a goal' }).click();
  const form = page.getByRole('dialog', { name: 'New savings goal' });
  await form.getByLabel('Name').fill('Laptop');
  await form.getByLabel('Target', { exact: true }).fill('12.000.000');
  await form.getByLabel('Already set aside').fill('2.000.000');
  await form.getByRole('button', { name: 'Create goal' }).click();
  await expect(page.getByText('Laptop created.')).toBeVisible();

  const row = rowOf(page, 'Laptop');
  await expect(row).toContainText('Rp 2.000.000');
  await expect(row).toContainText('17%');
  const earmarks = page.getByRole('region', { name: 'Set aside' });
  await expect(earmarks).toContainText('Rp 2.000.000');
  await expect(earmarks).toContainText('Rp 8.000.000'); // not set aside of Rp 10.000.000
  await expect(earmarks).toContainText('doesn’t move it or change your net worth');

  await row.getByRole('link').click();
  await page.getByRole('button', { name: 'Set aside' }).click();
  const move = page.getByRole('dialog', { name: 'Laptop' });
  await move.getByLabel('Amount').fill('10.000.000');
  await move.getByRole('button', { name: 'Set aside' }).click();
  await expect(page.getByText('Laptop reached. Well done.')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Laptop/ }).getByText('Reached')).toBeVisible();

  await page.getByRole('button', { name: 'Take out' }).click();
  await move.getByLabel('Amount').fill('20.000.000');
  await move.getByRole('button', { name: 'Take out' }).click();
  await expect(move.getByText('That’s more than is set aside for this goal.')).toBeVisible();
  await move.getByLabel('Amount').fill('1.500.000');
  await move.getByRole('button', { name: 'Take out' }).click();
  await expect(page.getByText('Taken out of the goal.')).toBeVisible();
  const progress = page.getByRole('region', { name: 'Progress' });
  await expect(progress).toContainText('Rp 10.500.000');
  await expect(page.getByRole('heading', { name: /Laptop/ }).getByText('Reached')).toHaveCount(0);

  // Undo the withdrawal from the history.
  const history = page.getByRole('list', { name: 'Contributions' });
  await expect(history.getByRole('listitem')).toHaveCount(3);
  await history
    .getByRole('listitem')
    .filter({ hasText: '−Rp 1.500.000' })
    .getByRole('button')
    .click();
  await expect(page.getByText('Entry removed.')).toBeVisible();
  await expect(progress).toContainText('Rp 12.000.000');

  // Nothing moved: account totals are exactly as before.
  const after = (await apiAs<{ summary: AccountsSummary }>(account, 'GET', '/api/accounts'))
    .summary;
  expect(after).toEqual(before);
  await page.goto('/app');
  await expect(page.getByRole('region', { name: 'Accounts' })).toContainText(
    'Of which Rp 12.000.000 is set aside for goals',
  );
});

test('goals: warns when more is set aside than the accounts hold', async ({ page, supabase }) => {
  const account = await setup(supabase);
  await apiAs<GoalDetail>(account, 'POST', '/api/goals', {
    name: 'House deposit',
    targetAmount: '150000000',
    initialAmount: '12000000',
  });
  await signInDirect(page, account);
  await page.goto('/app/goals');
  const earmarks = page.getByRole('region', { name: 'Set aside' });
  await expect(earmarks).toContainText('You’ve set aside more than your accounts hold');
  await expect(earmarks).toContainText('−Rp 2.000.000');
});

for (const [name, viewport, scheme] of [
  ['goals-desktop-light', { width: 1280, height: 900 }, 'light'],
  ['goals-mobile-dark', { width: 390, height: 844 }, 'dark'],
] as const) {
  test(`goals render: ${name}`, async ({ browser, supabase }) => {
    const account = await setup(supabase);
    const make = (body: Record<string, unknown>) =>
      apiAs<GoalDetail>(account, 'POST', '/api/goals', body);
    const fund = await make({
      name: 'Emergency fund',
      targetAmount: '15000000',
      targetDate: '2027-06-30',
      initialAmount: '4500000',
    });
    await make({
      name: 'Japan trip',
      targetAmount: '30000000',
      targetDate: '2027-04-01',
      initialAmount: '2500000',
    });
    await make({ name: 'Laptop', targetAmount: '1500000', initialAmount: '1500000' });
    const context = await browser.newContext({
      baseURL: E2E.webOrigin,
      viewport,
      colorScheme: scheme,
    });
    const page = await context.newPage();
    await page.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => supabase.handle(route));
    await signInDirect(page, account);
    await page.goto('/app/goals');
    await expect(page.getByRole('link', { name: 'Emergency fund', exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shot(page, name);
    await page.goto(`/app/goals/${fund.id}`);
    await expect(page.getByRole('region', { name: 'Progress' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shot(page, `${name}-detail`);
    await context.close();
  });
}
