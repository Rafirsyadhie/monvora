import { readFile } from 'node:fs/promises';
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
const thisMonth = (day: number) => {
  const [y, m] = today().split('-');
  return `${String(day).padStart(2, '0')}/${m}/${y}`;
};

/** A BCA-style export: day/month dates, comma decimals, DB/CR markers. */
const csv = () =>
  [
    'Tanggal,Keterangan,Mutasi,Kategori',
    `${thisMonth(1)},Sewa kos,"4.500.000,00 DB",Housing`,
    `${thisMonth(2)},Gaji November,"15.000.000,00 CR",Salary`,
    `31/02/2026,Tanggal salah,"10.000,00 DB",`,
    `${thisMonth(1)},Sewa kos,"4.500.000,00 DB",Housing`,
  ].join('\r\n');

async function onboard(supabase: { createAccount: () => Promise<Account> }) {
  const account = await supabase.createAccount();
  await apiAs(account, 'POST', '/api/onboarding', defaultOnboarding);
  return account;
}

test('import: map, check, import, undo; export CSV and JSON', async ({ page, supabase }) => {
  const account = await onboard(supabase);
  await signInDirect(page, account);
  await page.goto('/app');
  await page.getByRole('link', { name: 'Import & export' }).first().click();
  await expect(page).toHaveURL(/\/app\/data$/);

  await page.locator('input[type="file"]').setInputFiles({
    name: 'bca-november.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv(), 'utf8'),
  });
  // The columns are guessed from the headers and values.
  await expect(page.getByRole('button', { name: /Date column/ })).toContainText('Tanggal');
  await expect(page.getByRole('button', { name: /Date format/ })).toContainText('DD/MM/YYYY');
  await expect(page.getByRole('button', { name: /Amount column/ })).toContainText('Mutasi');
  await expect(page.getByRole('button', { name: /Decimal separator/ })).toContainText('Comma');

  await page.getByLabel('Save this mapping as').fill('BCA');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page.getByText('Saved “BCA” for next time.')).toBeVisible();

  await page.getByRole('button', { name: 'Check rows' }).click();
  const rows = page.getByRole('list', { name: 'Rows' });
  await expect(page.getByLabel('Rows', { exact: true })).toContainText('Ready2');
  await expect(page.getByLabel('Rows', { exact: true })).toContainText('Possible duplicates1');
  await expect(page.getByLabel('Rows', { exact: true })).toContainText('Can’t import1');
  await expect(rows).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Problems' })).toContainText(
    'Line 4: “31/02/2026” isn’t a date',
  );
  await expect(page.getByRole('checkbox', { name: 'Import line 4' })).toBeDisabled();
  await expect(page.getByRole('checkbox', { name: 'Import line 5' })).not.toBeChecked();

  const [problems] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download the list' }).click(),
  ]);
  expect(problems.suggestedFilename()).toBe('import-problems.csv');
  expect(await readFile((await problems.path())!, 'utf8')).toContain('31/02/2026');

  await page.getByRole('button', { name: 'Import 2 transactions' }).click();
  await expect(page.getByText('Imported 2 transactions.')).toBeVisible();
  const history = page.getByRole('list', { name: 'Recent imports' });
  await expect(history).toContainText('bca-november.csv');
  await expect(history).toContainText('2 of 4 rows');

  const listed = await apiAs<{ transactions: { description: string; amount: string }[] }>(
    account,
    'GET',
    '/api/transactions',
  );
  expect(listed.transactions.map((t) => [t.description, t.amount]).sort()).toEqual([
    ['Gaji November', '15000000.0000'],
    ['Sewa kos', '4500000.0000'],
  ]);

  // Exports.
  const [csvDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download CSV' }).click(),
  ]);
  expect(csvDownload.suggestedFilename()).toBe(`monvora-transactions-${today()}.csv`);
  const csvText = await readFile((await csvDownload.path())!, 'utf8');
  expect(csvText.charCodeAt(0)).toBe(0xfeff);
  expect(csvText).toContain('Date,Type,Account,Category,Description');
  expect(csvText).toContain('Gaji November');

  const [jsonDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download all my data' }).click(),
  ]);
  expect(jsonDownload.suggestedFilename()).toBe(`monvora-export-${today()}.json`);
  const exported = JSON.parse(await readFile((await jsonDownload.path())!, 'utf8'));
  expect(exported).toMatchObject({ format: 'monvora.export', version: 1 });
  expect(exported.counts).toMatchObject({ transactions: 2, importProfiles: 1, importBatches: 1 });

  // Undo the whole import.
  await history.getByRole('button', { name: /Undo import/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Undo import' }).click();
  await expect(page.getByText('Import undone: 2 transactions removed.')).toBeVisible();
  await expect(history).toHaveCount(0);
  const after = await apiAs<{ transactions: unknown[] }>(account, 'GET', '/api/transactions');
  expect(after.transactions).toHaveLength(0);
});

test('import: a saved profile maps the next file', async ({ page, supabase }) => {
  const account = await onboard(supabase);
  await apiAs(account, 'POST', '/api/imports/profiles', {
    name: 'Jago',
    mapping: {
      hasHeader: true,
      delimiter: ';',
      dateColumn: 'Date',
      dateFormat: 'YYYY-MM-DD',
      amountMode: 'split',
      amountColumn: null,
      negativeMeans: 'expense',
      debitColumn: 'Out',
      creditColumn: 'In',
      decimalSeparator: '.',
      descriptionColumn: 'Note',
      notesColumn: null,
      categoryColumn: null,
      currencyColumn: null,
    },
  });
  await signInDirect(page, account);
  await page.goto('/app/data');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'jago.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      `Date;Note;Out;In\r\n${today()};Kopi;45000;\r\n${today()};Refund;;120000\r\n`,
      'utf8',
    ),
  });
  await page.getByRole('button', { name: /Saved profile/ }).click();
  await page.getByRole('option', { name: 'Jago' }).click();
  await expect(page.getByText('Using “Jago”.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Money out column/ })).toContainText('Out');
  await page.getByRole('button', { name: 'Check rows' }).click();
  await expect(page.getByLabel('Rows', { exact: true })).toContainText('Ready2');
  await page.getByRole('button', { name: 'Import 2 transactions' }).click();
  await expect(page.getByText('Imported 2 transactions.')).toBeVisible();
});

for (const [name, viewport, scheme] of [
  ['data-desktop-light', { width: 1280, height: 900 }, 'light'],
  ['data-mobile-dark', { width: 390, height: 844 }, 'dark'],
] as const) {
  test(`import render: ${name}`, async ({ browser, supabase }) => {
    const account = await onboard(supabase);
    const context = await browser.newContext({
      baseURL: E2E.webOrigin,
      viewport,
      colorScheme: scheme,
    });
    const page = await context.newPage();
    await page.route(`${E2E.supabaseUrl}/auth/v1/**`, (route) => supabase.handle(route));
    await signInDirect(page, account);
    await page.goto('/app/data');
    await page.locator('input[type="file"]').setInputFiles({
      name: 'bca-november.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv(), 'utf8'),
    });
    await page.getByRole('button', { name: 'Check rows' }).click();
    await expect(page.getByRole('button', { name: 'Import 2 transactions' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shot(page, name);
    await context.close();
  });
}
