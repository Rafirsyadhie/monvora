import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  TRANSACTION_CSV_COLUMNS,
  monvoraExportSchema,
  parseCsv,
  type AccountDto,
  type MonvoraExport,
} from '@monvora/shared';
import { EXPORT_SCHEMA } from '../src/modules/export/export.service.js';
import { createTestContext, type TestContext } from './context.js';

let ctx: TestContext;
beforeAll(async () => {
  // Monday 16 November 2026, noon in Jakarta.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-16T05:00:00Z'));
  ctx = await createTestContext();
});
afterAll(async () => {
  await ctx.close();
  vi.useRealTimers();
});

type Api = ReturnType<TestContext['as']>;

async function ok<T>(res: { status: number; body: { data: T } }) {
  if (res.status >= 300) throw new Error(`${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data;
}

async function seed(api: Api, bca: string) {
  const { categories } = (await api.get('/api/categories')).body.data as {
    categories: { id: string; systemKey: string | null }[];
  };
  const cat = (key: string) => categories.find((c) => c.systemKey === key)!.id;
  const coffee = await ok<{ id: string }>(
    await api.post('/api/categories', {
      name: 'Coffee',
      kind: 'expense',
      parentId: cat('eating_out'),
    }),
  );
  const savings = await ok<AccountDto>(
    await api.post('/api/accounts', { name: 'Jago', kind: 'savings', openingBalance: '0' }),
  );
  const card = await ok<AccountDto>(
    await api.post('/api/accounts', {
      name: 'BNI Card',
      kind: 'credit_card',
      openingBalance: '-1000000',
    }),
  );
  const tx = (body: Record<string, unknown>) => api.post('/api/transactions', body).then(ok);
  await tx({
    type: 'income',
    accountId: bca,
    categoryId: cat('salary'),
    amount: '15000000',
    occurredOn: '2026-11-01',
    description: 'Salary',
  });
  await tx({
    type: 'expense',
    accountId: bca,
    categoryId: coffee.id,
    amount: '45000.5',
    occurredOn: '2026-11-03',
    description: '=HYPERLINK("https://evil.example","click")',
    notes: 'Flat white, "large", extra shot',
  });
  await tx({
    type: 'transfer',
    accountId: bca,
    counterAccountId: savings.id,
    amount: '2000000',
    occurredOn: '2026-11-05',
  });
  await ok(
    await api.post('/api/budgets', {
      name: 'Coffee',
      period: 'month',
      categoryIds: [coffee.id],
      amount: '500000',
    }),
  );
  await ok(
    await api.post('/api/recurring', {
      type: 'expense',
      accountId: bca,
      categoryId: cat('subscriptions'),
      amount: '186000',
      description: 'Netflix',
      frequency: 'monthly',
      startDate: '2026-11-20',
    }),
  );
  await ok(await api.put(`/api/debts/${card.id}/terms`, { dueDay: 25, minimumPayment: '100000' }));
  await ok(
    await api.post(`/api/debts/${card.id}/payments`, {
      fromAccountId: bca,
      total: '300000',
      interest: '20000',
      paidOn: '2026-11-10',
    }),
  );
  await ok(
    await api.post('/api/goals', {
      name: 'Laptop',
      targetAmount: '10000000',
      initialAmount: '1000000',
    }),
  );
  await ok(
    await api.post('/api/assets', {
      name: 'Motorbike',
      category: 'vehicle',
      value: '18000000',
      valuedOn: '2026-11-01',
    }),
  );
  await ok(
    await api.post('/api/imports/profiles', {
      name: 'BCA',
      mapping: {
        hasHeader: true,
        delimiter: ',',
        dateColumn: 'Date',
        dateFormat: 'YYYY-MM-DD',
        amountMode: 'signed',
        amountColumn: 'Amount',
        negativeMeans: 'expense',
        debitColumn: null,
        creditColumn: null,
        decimalSeparator: '.',
        descriptionColumn: null,
        notesColumn: null,
        categoryColumn: null,
        currencyColumn: null,
      },
    }),
  );
  return { savings, card };
}

describe('transactions CSV export', () => {
  it('downloads spreadsheet-friendly CSV that formulas can’t hijack', async () => {
    const { api, accountId } = await ctx.onboardedUser();
    const { savings } = await seed(api, accountId);
    const res = await api.get('/api/export/transactions.csv');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="monvora-transactions-2026-11-16.csv"',
    );
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.text.charCodeAt(0)).toBe(0xfeff);

    const { rows } = parseCsv(res.text, ',');
    expect(rows[0]).toEqual([...TRANSACTION_CSV_COLUMNS]);
    const col = (name: (typeof TRANSACTION_CSV_COLUMNS)[number]) =>
      TRANSACTION_CSV_COLUMNS.indexOf(name);
    const data = rows.slice(1);
    // Salary, coffee, transfer, card payment (transfer) and its interest (expense).
    const summary = data
      .map((r) => [r[col('Date')]!, r[col('Type')]!, r[col('Signed amount')]!])
      .sort((a, b) => a.join('|').localeCompare(b.join('|')));
    expect(summary).toEqual([
      ['2026-11-01', 'income', '15000000.0000'],
      ['2026-11-03', 'expense', '-45000.5000'],
      ['2026-11-05', 'transfer', '-2000000.0000'],
      ['2026-11-10', 'expense', '-20000.0000'],
      ['2026-11-10', 'transfer', '-300000.0000'],
    ]);
    const coffee = data[1]!;
    expect(coffee[col('Description')]).toBe(`'=HYPERLINK("https://evil.example","click")`);
    expect(coffee[col('Notes')]).toBe('Flat white, "large", extra shot');
    expect(coffee[col('Category')]).toBe('Coffee');
    expect(coffee[col('Base amount')]).toBe('45000.5000');
    expect(coffee[col('Rate source')]).toBe('identity');
    expect(data[2]![col('Transfer to')]).toBe('Jago');

    const filtered = parseCsv(
      (await api.get(`/api/export/transactions.csv?accountId=${savings.id}`)).text,
      ',',
    ).rows;
    expect(filtered.slice(1).map((r) => r[col('Type')])).toEqual(['transfer']);
    const ranged = parseCsv(
      (await api.get('/api/export/transactions.csv?from=2026-11-02&to=2026-11-05')).text,
      ',',
    ).rows;
    expect(ranged).toHaveLength(3);
    expect(
      (await api.get('/api/export/transactions.csv?from=2026-11-05&to=2026-11-01')).status,
    ).toBe(400);
  });
});

describe('full JSON export', () => {
  it('exports every record, validated, versioned and without credentials', async () => {
    const owner = await ctx.onboardedUser();
    await seed(owner.api, owner.accountId);
    const stranger = await ctx.onboardedUser();
    await seed(stranger.api, stranger.accountId);

    const res = await owner.api.get('/api/export/data.json');
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="monvora-export-2026-11-16.json"',
    );
    expect(res.headers['cache-control']).toBe('no-store');
    const parsed = monvoraExportSchema.safeParse(JSON.parse(res.text));
    if (!parsed.success) throw new Error(JSON.stringify(parsed.error.issues.slice(0, 3)));
    const e: MonvoraExport = parsed.data;

    expect(e).toMatchObject({
      format: 'monvora.export',
      version: 1,
      profile: { displayName: 'Rina Wijaya', baseCurrency: 'IDR' },
    });
    expect(e.counts).toEqual({
      accounts: 3,
      categories: 24,
      transactions: 5,
      budgets: 1,
      budgetCategories: 1,
      budgetLimits: 1,
      recurringRules: 1,
      recurringOccurrences: 0,
      debtTerms: 1,
      debtPayments: 1,
      savingsGoals: 1,
      savingsContributions: 1,
      manualAssets: 1,
      assetValuations: 1,
      importProfiles: 1,
      importBatches: 0,
    });
    // Exact amounts survive as strings.
    expect(
      e.data.transactions.find((t) => t.type === 'expense' && t.amount === '45000.5000'),
    ).toBeTruthy();

    // No owner ids, no auth data, nothing of anyone else.
    expect(res.text).not.toContain(owner.user.userId);
    expect(res.text).not.toContain(stranger.user.userId);
    expect(res.text).not.toMatch(/userId|user_id|password|access_token|refresh_token|jwt/i);
    const ownIds = new Set(e.data.accounts.map((a) => a.id));
    const strangerAccounts = (await stranger.api.get('/api/accounts')).body.data
      .accounts as AccountDto[];
    expect(strangerAccounts.some((a) => ownIds.has(a.id))).toBe(false);

    // The schema tag follows the migration journal.
    const journal = JSON.parse(
      readFileSync(new URL('../src/db/migrations/meta/_journal.json', import.meta.url), 'utf8'),
    ) as { entries: { tag: string }[] };
    expect(EXPORT_SCHEMA).toBe(journal.entries.at(-1)!.tag);
    expect(e.schema).toBe(EXPORT_SCHEMA);
  });

  it('rejects an export whose references don’t hold together', async () => {
    const { api, accountId } = await ctx.onboardedUser();
    await seed(api, accountId);
    const e = JSON.parse((await api.get('/api/export/data.json')).text) as MonvoraExport;
    e.data.accounts = e.data.accounts.filter((a) => a.id !== accountId);
    const result = monvoraExportSchema.safeParse(e);
    expect(result.success).toBe(false);
    expect(result.error!.issues.some((i) => i.message === 'Unknown account.')).toBe(true);
    expect(result.error!.issues.some((i) => i.path.join('.') === 'counts.accounts')).toBe(true);
  });
});
