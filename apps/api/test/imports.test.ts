import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type {
  AccountDto,
  ImportBatchDto,
  ImportMapping,
  ImportPreview,
  ImportProfileDto,
  ImportResult,
} from '@monvora/shared';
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

const mapping: ImportMapping = {
  hasHeader: true,
  delimiter: ',',
  dateColumn: 'Tanggal',
  dateFormat: 'DD/MM/YYYY',
  amountMode: 'signed',
  amountColumn: 'Jumlah',
  negativeMeans: 'expense',
  debitColumn: null,
  creditColumn: null,
  decimalSeparator: ',',
  descriptionColumn: 'Keterangan',
  notesColumn: null,
  categoryColumn: 'Kategori',
  currencyColumn: 'Mata uang',
};

const rows = [
  ['Tanggal', 'Keterangan', 'Jumlah', 'Kategori', 'Mata uang'],
  ['01/11/2026', 'Sewa kos', '-4.500.000', 'Housing', 'IDR'], // line 2
  ['02/11/2026', 'Gaji', '15.000.000', 'Salary', 'IDR'], // 3
  ['03/11/2026', 'Kopi', '-45.000', 'Coffee', 'IDR'], // 4: no such category → default
  ['03/11/2026', 'Kopi', '-45.000', 'Coffee', 'IDR'], // 5: same as line 4
  ['31/11/2026', 'Bad date', '-1', '', 'IDR'], // 6
  ['05/11/2026', 'Dollars', '-10', 'Shopping', 'USD'], // 7: wrong currency
  ['05/11/2026', 'Belanja', '-250.000', 'Groceries', 'IDR'], // 8: already in the account
];

async function setup() {
  const user = await ctx.onboardedUser();
  const { categories } = (await user.api.get('/api/categories')).body.data as {
    categories: { id: string; systemKey: string | null; name: string }[];
  };
  const cat = (key: string) => categories.find((c) => c.systemKey === key)!.id;
  const request = {
    accountId: user.accountId,
    fileName: 'bca-november.csv',
    mapping,
    rows,
    defaultExpenseCategoryId: cat('other_expense'),
    defaultIncomeCategoryId: cat('other_income'),
  };
  await user.api.post('/api/transactions', {
    type: 'expense',
    accountId: user.accountId,
    categoryId: cat('groceries'),
    amount: '250000',
    occurredOn: '2026-11-05',
    description: 'Groceries',
  });
  return { ...user, cat, request };
}

const count = async (api: Api) =>
  (await api.get('/api/transactions')).body.data.totals.count as number;

describe('CSV import', () => {
  it('previews every row: matches, defaults, duplicates and errors', async () => {
    const { api, request } = await setup();
    const res = await api.post('/api/imports/preview', request);
    expect(res.status).toBe(200);
    const p = res.body.data as ImportPreview;
    expect(p.mappingErrors).toEqual([]);
    expect(p.summary).toEqual({ rows: 7, ready: 3, duplicates: 2, errors: 2 });
    expect(
      p.lines.map((l) => [
        l.line,
        l.status,
        l.type,
        l.amount,
        l.category?.name,
        l.category?.matched,
      ]),
    ).toEqual([
      [2, 'ready', 'expense', '4500000.0000', 'Housing', true],
      [3, 'ready', 'income', '15000000.0000', 'Salary', true],
      [4, 'ready', 'expense', '45000.0000', 'Other expenses', false],
      [5, 'duplicate', 'expense', '45000.0000', 'Other expenses', false],
      [6, 'error', 'expense', '1.0000', 'Other expenses', false],
      [7, 'error', 'expense', '10.0000', 'Shopping', true],
      [8, 'duplicate', 'expense', '250000.0000', 'Groceries', true],
    ]);
    expect(p.lines[3]!.duplicateLine).toBe(4);
    expect(p.lines[6]!.duplicateOf).toMatchObject({ date: '2026-11-05', description: 'Groceries' });
    expect(p.lines[4]!.errors[0]).toEqual({
      field: 'date',
      message: '“31/11/2026” isn’t a date in DD/MM/YYYY format.',
    });
    expect(p.lines[5]!.errors[0]!.message).toBe('This row is in USD, but BCA Payroll is in IDR.');
    // A preview changes nothing.
    expect(await count(api)).toBe(1);
  });

  it('imports the chosen rows as one unit, then undoes them', async () => {
    const { api, accountId, request } = await setup();
    const before = (await api.get(`/api/accounts/${accountId}`)).body.data as AccountDto;
    const res = await api.post('/api/imports', {
      ...request,
      include: [2, 3, 4, 8],
      confirmDuplicates: [8],
    });
    expect(res.status).toBe(201);
    const result = res.body.data as ImportResult;
    expect(result).toMatchObject({ imported: 4, skipped: 3 });

    const list = (await api.get('/api/transactions?sort=date_asc')).body.data;
    expect(list.totals.count).toBe(5);
    const imported = list.transactions.filter(
      (t: { description: string }) => t.description !== 'Groceries',
    );
    expect(
      imported.map(
        (t: {
          description: string;
          type: string;
          amount: string;
          baseAmount: string;
          category: { name: string };
        }) => [t.description, t.type, t.amount, t.baseAmount, t.category.name],
      ),
    ).toEqual([
      ['Sewa kos', 'expense', '4500000.0000', '4500000.0000', 'Housing'],
      ['Gaji', 'income', '15000000.0000', '15000000.0000', 'Salary'],
      ['Kopi', 'expense', '45000.0000', '45000.0000', 'Other expenses'],
      ['Belanja', 'expense', '250000.0000', '250000.0000', 'Groceries'],
    ]);
    const after = (await api.get(`/api/accounts/${accountId}`)).body.data as AccountDto;
    // +15.000.000 − 4.500.000 − 45.000 − 250.000
    expect(Number(after.balance) - Number(before.balance)).toBe(10205000);

    const batches = (await api.get('/api/imports')).body.data as ImportBatchDto[];
    expect(batches).toMatchObject([
      {
        id: result.batchId,
        fileName: 'bca-november.csv',
        account: { name: 'BCA Payroll' },
        rowCount: 7,
        importedCount: 4,
        remaining: 4,
      },
    ]);

    const undo = await api.delete(`/api/imports/${result.batchId}`);
    expect(undo.body.data).toEqual({ removed: 4 });
    expect(await count(api)).toBe(1);
    expect((await api.get('/api/imports')).body.data).toEqual([]);
    expect((await api.delete(`/api/imports/${result.batchId}`)).status).toBe(404);
  });

  it('refuses rows with errors, unconfirmed duplicates and double submits, importing nothing', async () => {
    const { api, request } = await setup();
    const withError = await api.post('/api/imports', { ...request, include: [2, 6] });
    expect(withError.status).toBe(400);
    expect(withError.body.error.message).toBe(
      '1 of the chosen rows can’t be imported. Nothing was imported.',
    );
    expect(withError.body.error.details).toEqual([
      { path: 'line 6', message: 'Row 6: “31/11/2026” isn’t a date in DD/MM/YYYY format.' },
    ]);
    const unconfirmed = await api.post('/api/imports', { ...request, include: [2, 8] });
    expect(unconfirmed.status).toBe(409);
    expect(await count(api)).toBe(1);

    expect((await api.post('/api/imports', { ...request, include: [2, 3] })).status).toBe(201);
    // The same rows again (a double submit): they now match what was just imported.
    const again = await api.post('/api/imports', { ...request, include: [2, 3] });
    expect(again.status).toBe(409);
    expect(again.body.error.message).toMatch(/Check the preview again/);
    expect(await count(api)).toBe(3);
  });

  it('leaves nothing behind when the database refuses a row', async () => {
    const { api, request } = await setup();
    // Simulate a failure on the last row, after the others were written.
    await ctx.testDb.client.exec(`
      create function app.refuse_boom() returns trigger language plpgsql as $$
      begin
        if new.description = 'BOOM' then raise exception 'refused'; end if;
        return new;
      end $$;
      create trigger refuse_boom before insert on app.transactions
        for each row execute function app.refuse_boom();`);
    try {
      const res = await api.post('/api/imports', {
        ...request,
        rows: [...rows.slice(0, 4), ['04/11/2026', 'BOOM', '-1.000', '', 'IDR']],
        include: [2, 3, 4, 5],
      });
      expect(res.status).toBe(500);
      expect(await count(api)).toBe(1);
      expect((await api.get('/api/imports')).body.data).toEqual([]);
    } finally {
      await ctx.testDb.client.exec(
        'drop trigger refuse_boom on app.transactions; drop function app.refuse_boom();',
      );
    }
  });

  it('converts each row of a foreign account at its date’s rate, or flags it', async () => {
    const { api, cat, request } = await setup();
    const wise = (
      await api.post('/api/accounts', {
        name: 'Wise',
        kind: 'bank',
        currency: 'USD',
        openingBalance: '0',
      })
    ).body.data as AccountDto;
    const usd = {
      ...request,
      accountId: wise.id,
      mapping: { ...mapping, decimalSeparator: '.' as const, currencyColumn: null },
    };
    const res = await api.post('/api/imports', {
      ...usd,
      rows: [rows[0]!, ['13/11/2026', 'Hosting', '-10.50', 'bills & SUBSCRIPTIONS', '']],
      include: [2],
    });
    expect(res.status).toBe(201);
    const t = (await api.get(`/api/transactions?accountId=${wise.id}`)).body.data.transactions[0];
    expect(t).toMatchObject({
      amount: '10.5000',
      currency: 'USD',
      baseAmount: '168000.0000',
      fxSource: 'ecb',
      fxRateDate: '2026-11-13',
    });
    expect(t.category.id).toBe(cat('subscriptions'));

    ctx.rates.failing = true;
    try {
      const offline = await api.post('/api/imports', {
        ...usd,
        rows: [rows[0]!, ['01/06/2025', 'Old hosting', '-10', '', '']],
        include: [2],
      });
      expect(offline.status).toBe(201);
    } finally {
      ctx.rates.failing = false;
    }
    const old = (await api.get(`/api/transactions?accountId=${wise.id}&q=Old`)).body.data
      .transactions[0];
    expect(old).toMatchObject({ baseAmount: null, fxRate: null });
  });

  it('reports mapping problems and validates the request', async () => {
    const { api, cat, request } = await setup();
    const p = (
      await api.post('/api/imports/preview', {
        ...request,
        rows: [
          ['Date', 'Amount'],
          ['01/11/2026', '5'],
        ],
      })
    ).body.data as ImportPreview;
    expect(p.mappingErrors[0]).toBe('Date: there’s no “Tanggal” column in this file.');
    expect(p.lines).toEqual([]);
    expect(
      (await api.post('/api/imports', { ...request, rows: [['Date']], include: [2] })).status,
    ).toBe(400);

    const wrongKind = await api.post('/api/imports/preview', {
      ...request,
      defaultExpenseCategoryId: cat('salary'),
    });
    expect(wrongKind.status).toBe(400);
    expect(wrongKind.body.error.details[0].path).toBe('defaultExpenseCategoryId');

    const other = await ctx.onboardedUser();
    const foreign = await api.post('/api/imports/preview', {
      ...request,
      accountId: other.accountId,
    });
    expect(foreign.status).toBe(400);
    expect(foreign.body.error.details[0]).toMatchObject({
      path: 'accountId',
      message: 'Choose one of your accounts.',
    });

    const tooMany = await api.post('/api/imports/preview', {
      ...request,
      rows: Array.from({ length: 2002 }, () => ['01/11/2026']),
    });
    expect(tooMany.status).toBe(400);
  });

  it('previews a full 2,000-row file (bigger than the usual request limit)', async () => {
    const { api, request } = await setup();
    const big = [
      rows[0]!,
      ...Array.from({ length: 2000 }, (_, i) => [
        `${String((i % 28) + 1).padStart(2, '0')}/10/2026`,
        `Row ${i} ${'x'.repeat(60)}`,
        `-${1000 + i}`,
        'Groceries',
        'IDR',
      ]),
    ];
    const res = await api.post('/api/imports/preview', { ...request, rows: big });
    expect(res.status).toBe(200);
    expect((res.body.data as ImportPreview).summary).toMatchObject({ rows: 2000, ready: 2000 });
    // Other endpoints keep the small limit.
    const huge = await api.post('/api/categories', { name: 'x'.repeat(200_000), kind: 'expense' });
    expect(huge.status).toBe(413);
  });
});

describe('import mapping profiles', () => {
  it('saves, renames and deletes profiles per user', async () => {
    const { api } = await ctx.onboardedUser();
    const created = await api.post('/api/imports/profiles', { name: 'BCA', mapping });
    expect(created.status).toBe(201);
    const profile = created.body.data as ImportProfileDto;
    expect(profile).toMatchObject({ name: 'BCA', mapping, version: 1 });
    expect((await api.post('/api/imports/profiles', { name: 'bca', mapping })).status).toBe(409);
    expect(
      (
        await api.post('/api/imports/profiles', {
          name: 'Bad',
          mapping: { ...mapping, amountColumn: null },
        })
      ).status,
    ).toBe(400);

    const renamed = await api.patch(`/api/imports/profiles/${profile.id}`, {
      name: 'BCA Tahapan',
      version: 1,
    });
    expect(renamed.body.data).toMatchObject({ name: 'BCA Tahapan', version: 2 });
    expect(
      (await api.patch(`/api/imports/profiles/${profile.id}`, { name: 'Old', version: 1 })).status,
    ).toBe(409);

    const other = await ctx.onboardedUser();
    expect((await other.api.get('/api/imports/profiles')).body.data).toEqual([]);
    expect((await other.api.delete(`/api/imports/profiles/${profile.id}`)).status).toBe(404);

    expect((await api.get('/api/imports/profiles')).body.data).toHaveLength(1);
    expect((await api.delete(`/api/imports/profiles/${profile.id}`)).status).toBe(204);
    expect((await api.get('/api/imports/profiles')).body.data).toEqual([]);
  });
});
