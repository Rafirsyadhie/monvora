import { E2E } from './support/constants';
import {
  apiAs,
  defaultOnboarding,
  expect,
  expectNoHorizontalOverflow,
  shot,
  signInWithForm,
  test,
} from './support/fixtures';

test.describe('sign in', () => {
  test('validates, keeps typing focus, and explains wrong passwords', async ({
    page,
    supabase,
  }) => {
    const account = await supabase.createAccount();
    await page.goto('/sign-in');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByLabel('Email')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByLabel('Email')).toBeFocused();

    await page.getByLabel('Email').pressSequentially(account.email, { delay: 10 });
    await expect(page.getByLabel('Email')).toHaveValue(account.email);
    await expect(page.getByLabel('Email')).toBeFocused();
    await expect(page.getByLabel('Email')).not.toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute(
      'aria-invalid',
      'true',
    );

    await page.getByLabel('Password', { exact: true }).fill('wrong-pass1');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('That email and password don’t match.')).toBeVisible();
  });

  test('offers a resend with cooldown for unconfirmed emails', async ({ page, supabase }) => {
    const account = await supabase.createAccount({ confirmed: false });
    await signInWithForm(page, account);
    await expect(page.getByText('Confirm your email to sign in.')).toBeVisible();
    await page.getByRole('button', { name: 'Resend email' }).click();
    await expect(page.getByText('Sent. It can take a minute to arrive.')).toBeVisible();
    await expect(page.getByRole('button', { name: /Resend in \d+s/ })).toBeDisabled();
  });

  test('sends new users to onboarding and onboarded users to the app, replacing history', async ({
    page,
    supabase,
  }) => {
    const fresh = await supabase.createAccount();
    await signInWithForm(page, fresh);
    await expect(page).toHaveURL(/\/onboarding$/);

    const onboarded = await supabase.createAccount();
    await apiAs(onboarded, 'POST', '/api/onboarding', defaultOnboarding);
    const context = await page.context().browser()!.newContext({ baseURL: E2E.webOrigin });
    const page2 = await context.newPage();
    await page2.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => supabase.handle(route));
    await page2.goto('/sign-in');
    const before = await page2.evaluate(() => history.length);
    await page2.getByLabel('Email').fill(onboarded.email);
    await page2.getByLabel('Password', { exact: true }).fill(onboarded.password);
    await page2.getByRole('button', { name: 'Sign in' }).click();
    await expect(page2).toHaveURL(/\/app$/);
    await expect(page2.getByRole('heading', { name: 'Hello, Rina Wijaya' })).toBeVisible();
    expect(await page2.evaluate(() => history.length)).toBe(before);
    await context.close();
  });

  test('returns to the protected page afterwards and ignores off-site next links', async ({
    page,
    supabase,
  }) => {
    const account = await supabase.createAccount();
    await apiAs(account, 'POST', '/api/onboarding', defaultOnboarding);
    await page.goto('/app/settings');
    await expect(page).toHaveURL(/\/sign-in\?next=%2Fapp%2Fsettings$/);
    await page.getByLabel('Email').fill(account.email);
    await page.getByLabel('Password', { exact: true }).fill(account.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/app\/settings$/);

    await page.getByRole('button', { name: 'Sign out' }).first().click();
    await expect(page).toHaveURL(/\/sign-in/);
    expect(await page.evaluate(() => localStorage.getItem('monvora.auth'))).toBeNull();

    await page.goto(`/sign-in?next=${encodeURIComponent('//evil.example/steal')}`);
    await page.getByLabel('Email').fill(account.email);
    await page.getByLabel('Password', { exact: true }).fill(account.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(`${E2E.webOrigin}/app`);
  });

  test('explains an API outage and recovers on retry', async ({ page, supabase }) => {
    const account = await supabase.createAccount();
    await apiAs(account, 'POST', '/api/onboarding', defaultOnboarding);
    let down = true;
    await page.route(`${E2E.apiUrl}/api/me`, (route) =>
      down ? route.abort('connectionrefused') : route.continue(),
    );
    await signInWithForm(page, account);
    await expect(page.getByText('Couldn’t load your profile')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/didn’t answer/)).toBeVisible();
    down = false;
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByRole('heading', { name: 'Hello, Rina Wijaya' })).toBeVisible();
  });
});

test.describe('sign up and email links', () => {
  test('validates passwords live, then shows check-your-inbox', async ({ page, supabase }) => {
    void supabase;
    await page.goto('/sign-up');
    await page.getByLabel('Email').fill('new.person@example.com');
    await page.getByLabel('Password', { exact: true }).fill('short');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await page.getByLabel('Password', { exact: true }).fill('monvora2026');
    await expect(page.getByLabel('Password', { exact: true })).not.toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await expect(page.getByText('Use at least 8 characters.')).toHaveCount(0);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
    await expect(page.getByText('new.person@example.com')).toBeVisible();
    await page.getByRole('button', { name: 'Use a different email' }).click();
    await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
  });

  test('confirmation links: expired explains itself; valid signs in', async ({
    page,
    supabase,
  }) => {
    const account = await supabase.createAccount({ confirmed: false });
    await page.goto('/auth/confirm?token_hash=expired&type=email');
    await expect(
      page.getByRole('heading', { name: 'This link has expired or was already used.' }),
    ).toBeVisible();
    await page.goto(
      `/auth/confirm?token_hash=${encodeURIComponent(`confirm:${account.email}`)}&type=email`,
    );
    await expect(page).toHaveURL(/\/onboarding$/);
  });

  test('forgot and reset password', async ({ page, supabase }) => {
    const account = await supabase.createAccount();
    await apiAs(account, 'POST', '/api/onboarding', defaultOnboarding);
    await page.goto('/forgot-password');
    await page.getByLabel('Email').fill(account.email);
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.getByText(/If an account exists for/)).toBeVisible();

    await page.goto('/reset-password');
    await expect(
      page.getByRole('heading', { name: 'Open the link from your email' }),
    ).toBeVisible();
    await page.goto(
      `/auth/confirm?token_hash=${encodeURIComponent(`recovery:${account.email}`)}&type=recovery`,
    );
    await expect(page).toHaveURL(/\/reset-password$/);
    await page.getByLabel('New password', { exact: true }).fill('newpass2026');
    await page.getByLabel('Confirm new password').fill('newpass2025');
    await page.getByRole('button', { name: 'Save new password' }).click();
    await expect(page.getByText('The passwords don’t match.')).toBeVisible();
    await page.getByLabel('Confirm new password').fill('newpass2026');
    await page.getByRole('button', { name: 'Save new password' }).click();
    await expect(page.getByText('Your password has been updated.')).toBeVisible();
  });
});

test.describe('auth screens render well', () => {
  for (const [name, viewport, scheme] of [
    ['signin-desktop-dark', { width: 1440, height: 900 }, 'dark'],
    ['signin-mobile-light', { width: 390, height: 844 }, 'light'],
  ] as const) {
    test(name, async ({ browser }) => {
      const context = await browser.newContext({
        baseURL: E2E.webOrigin,
        viewport,
        colorScheme: scheme,
      });
      const page = await context.newPage();
      await page.goto('/sign-in');
      await expectNoHorizontalOverflow(page);
      await shot(page, name);
      await context.close();
    });
  }
});

test('a signed-out visit to the app asks the API for nothing', async ({ page }) => {
  // Route loaders start requests early for signed-in people only.
  const calls: string[] = [];
  page.on('request', (r) => {
    if (r.url().startsWith(`${E2E.apiUrl}/api/`)) calls.push(r.url().replace(E2E.apiUrl, ''));
  });
  await page.goto('/app/analytics');
  await expect(page).toHaveURL(/\/sign-in\?next=/);
  await expect(page.getByLabel('Email')).toBeVisible();
  await page.goto('/app');
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByLabel('Email')).toBeVisible();
  expect(calls).toEqual([]);
});
