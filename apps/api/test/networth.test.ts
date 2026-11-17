import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type {
  AccountDto,
  AccountsSummary,
  AssetDetail,
  AssetDto,
  NetWorthDto,
  OverviewDto,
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

async function created<T>(res: { status: number; body: { data: T } }): Promise<T> {
  if (res.status !== 201) throw new Error(`${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data;
}

const createAsset = async (api: Api, body: Record<string, unknown>) =>
  created<AssetDetail>(
    await api.post('/api/assets', { category: 'real_estate', valuedOn: '2026-11-01', ...body }),
  );

const netWorth = async (api: Api) => (await api.get('/api/net-worth')).body.data as NetWorthDto;

async function categoryId(api: Api, key: string): Promise<string> {
  const res = await api.get('/api/categories');
  return res.body.data.categories.find((c: { systemKey: string }) => c.systemKey === key).id;
}

describe('net worth: estimated assets', () => {
  // First, while no rate has been cached yet: an unavailable rate is left out, never guessed.
  it('leaves out an estimate it cannot convert, and says so', async () => {
    const { api } = await ctx.onboardedUser();
    ctx.rates.failing = true;
    try {
      const flat = await createAsset(api, {
        name: 'Singapore flat',
        currency: 'SGD',
        value: '800000',
      });
      expect(flat.baseValue).toBeNull();
      const nw = await netWorth(api);
      expect(nw).toMatchObject({
        net: '1000000.0000',
        estimated: '0.0000',
        unconvertedCount: 1,
        rateDate: null,
      });
      const overview = (await api.get('/api/overview')).body.data as OverviewDto;
      expect(overview.netWorth).toMatchObject({ net: '1000000.0000', unconvertedCount: 1 });
    } finally {
      ctx.rates.failing = false;
    }
    const nw = await netWorth(api);
    // 800,000 SGD × 12,500 = 10,000,000,000 IDR at today's ECB rate.
    expect(nw).toMatchObject({
      estimated: '10000000000.0000',
      net: '10001000000.0000',
      unconvertedCount: 0,
      rateDate: '2026-11-16',
    });
  });

  it('adds estimates to net worth, kept apart from real account balances', async () => {
    const { api } = await ctx.onboardedUser();
    await created(
      await api.post('/api/accounts', {
        name: 'BNI Card',
        kind: 'credit_card',
        openingBalance: '-5000000',
      }),
    );
    const before = (await api.get('/api/accounts')).body.data.summary as AccountsSummary;
    const house = await createAsset(api, { name: 'House in Depok', value: '1500000000' });
    expect(house).toMatchObject({
      category: 'real_estate',
      currency: 'IDR',
      value: '1500000000.0000',
      valuedOn: '2026-11-01',
      baseValue: '1500000000.0000',
      includeInNetWorth: true,
      archivedAt: null,
      version: 1,
      valuations: [{ value: '1500000000.0000', valuedOn: '2026-11-01', note: null }],
    });
    await createAsset(api, {
      name: 'Honda Vario',
      category: 'vehicle',
      value: '18000000',
      valuedOn: '2026-10-20',
    });

    // Account totals are untouched: estimates live only in net worth.
    expect((await api.get('/api/accounts')).body.data.summary).toEqual(before);

    const nw = await netWorth(api);
    expect(nw).toMatchObject({
      currency: 'IDR',
      today: '2026-11-16',
      since: '2026-10-20',
      assets: '1519000000.0000',
      liabilities: '-5000000.0000',
      net: '1514000000.0000',
      estimated: '1518000000.0000',
      unconvertedCount: 0,
      rateDate: null, // everything is in IDR
    });
    expect(nw.groups.map((g) => [g.key, g.total])).toEqual([
      ['cash', '1000000.0000'],
      ['estimates', '1518000000.0000'],
      ['owed', '-5000000.0000'],
    ]);
    const estimates = nw.groups.find((g) => g.key === 'estimates')!;
    expect(estimates.items.map((i) => [i.name, i.source, i.kind, i.valuedOn])).toEqual([
      ['Honda Vario', 'estimate', 'vehicle', '2026-10-20'],
      ['House in Depok', 'estimate', 'real_estate', '2026-11-01'],
    ]);
    expect(nw.groups.find((g) => g.key === 'cash')!.items[0]).toMatchObject({
      name: 'BCA Payroll',
      source: 'account',
      valuedOn: null,
    });

    const overview = (await api.get('/api/overview')).body.data as OverviewDto;
    expect(overview.accounts.summary.net).toBe('-4000000.0000');
    expect(overview.netWorth).toEqual({
      currency: 'IDR',
      assets: '1519000000.0000',
      liabilities: '-5000000.0000',
      net: '1514000000.0000',
      inAccounts: '1000000.0000',
      estimated: '1518000000.0000',
      estimateCount: 2,
      unconvertedCount: 0,
      rateDate: null,
      // Only the scooter (18M) was recorded at the end of October.
      change: { amount: '1496000000.0000', from: '2026-10-31' },
      trend: expect.any(Array),
    });
    // The trend ends with last month's end and today, matching the change above.
    expect(overview.netWorth.trend.slice(-2)).toEqual([
      { date: '2026-10-31', net: '18000000.0000' },
      { date: overview.today, net: '1514000000.0000' },
    ]);
  });

  it('builds a monthly history from the ledger and each date’s estimate', async () => {
    const { api, accountId: bca } = await ctx.onboardedUser();
    const mandiri = await created<AccountDto>(
      await api.post('/api/accounts', {
        name: 'Mandiri',
        kind: 'savings',
        openingBalance: '10000000',
        openingDate: '2026-06-15',
      }),
    );
    const tx = (body: Record<string, unknown>) => api.post('/api/transactions', body);
    await tx({
      type: 'income',
      accountId: mandiri.id,
      categoryId: await categoryId(api, 'salary'),
      amount: '2000000',
      occurredOn: '2026-08-10',
    });
    const groceries = await categoryId(api, 'groceries');
    await tx({
      type: 'expense',
      accountId: mandiri.id,
      categoryId: groceries,
      amount: '500000',
      occurredOn: '2026-10-05',
    });
    // Dated after today: account balances already include it, so does today's net worth.
    await tx({
      type: 'expense',
      accountId: mandiri.id,
      categoryId: groceries,
      amount: '100000',
      occurredOn: '2026-12-01',
    });
    // A transfer between accounts doesn't change net worth.
    await tx({
      type: 'transfer',
      accountId: mandiri.id,
      counterAccountId: bca,
      amount: '400000',
      occurredOn: '2026-11-02',
    });
    const car = await createAsset(api, {
      name: 'Car',
      category: 'vehicle',
      value: '200000000',
      valuedOn: '2026-09-01',
    });
    await created(
      await api.post(`/api/assets/${car.id}/valuations`, {
        value: '180000000',
        valuedOn: '2026-11-10',
        note: 'Dealer quote',
      }),
    );

    const nw = await netWorth(api);
    expect(nw.since).toBe('2026-06-15');
    expect(nw.history.map((p) => [p.date, p.net])).toEqual([
      ['2026-06-30', '10000000.0000'],
      ['2026-07-31', '10000000.0000'],
      ['2026-08-31', '12000000.0000'],
      ['2026-09-30', '212000000.0000'],
      ['2026-10-31', '211500000.0000'],
      ['2026-11-16', '192400000.0000'],
    ]);
    expect(nw.change).toEqual({
      month: { amount: '-19100000.0000', from: '2026-10-31' },
      year: null, // nothing recorded yet in November 2025
    });

    // Today's breakdown is exactly what the accounts page shows.
    const accounts = (await api.get('/api/accounts')).body.data;
    expect(accounts.summary.net).toBe('12400000.0000');
    expect(nw.net).toBe('192400000.0000');
    const savings = nw.groups.find((g) => g.key === 'savings')!;
    expect(savings.items[0]!.value).toBe(
      accounts.accounts.find((a: AccountDto) => a.id === mandiri.id).balance,
    );
  });

  it('converts foreign estimates at each date’s ECB rate', async () => {
    const { api } = await ctx.onboardedUser();
    await createAsset(api, {
      name: 'Rolex',
      category: 'valuables',
      currency: 'USD',
      value: '10000',
      valuedOn: '2026-11-10',
    });
    const nw = await netWorth(api);
    expect(nw.estimated).toBe('160000000.0000'); // 10,000 × 16,000
    expect(nw.groups.find((g) => g.key === 'estimates')!.items[0]).toMatchObject({
      currency: 'USD',
      value: '10000.0000',
      baseValue: '160000000.0000',
    });
    const list = (await api.get('/api/assets')).body.data as AssetDto[];
    expect(list[0]).toMatchObject({ name: 'Rolex', baseValue: '160000000.0000' });
  });

  it('leaves assets out of net worth when asked, and when archived', async () => {
    const { api } = await ctx.onboardedUser();
    const art = await createAsset(api, {
      name: 'Painting',
      category: 'valuables',
      value: '50000000',
      includeInNetWorth: false,
    });
    const boat = await createAsset(api, { name: 'Boat', category: 'vehicle', value: '20000000' });
    expect((await netWorth(api)).estimated).toBe('20000000.0000');

    const archived = await api.post(`/api/assets/${boat.id}/archive`, { version: 1 });
    expect(archived.body.data.archivedAt).not.toBeNull();
    expect((await netWorth(api)).estimated).toBe('0.0000');
    expect(((await api.get('/api/assets')).body.data as AssetDto[]).map((a) => a.name)).toEqual([
      'Painting',
    ]);
    expect(
      ((await api.get('/api/assets?includeArchived=true')).body.data as AssetDto[]).map(
        (a) => a.name,
      ),
    ).toEqual(['Boat', 'Painting']);
    const noValue = await api.post(`/api/assets/${boat.id}/valuations`, {
      value: '1',
      valuedOn: '2026-11-16',
    });
    expect(noValue.status).toBe(400);

    const counted = await api.patch(`/api/assets/${art.id}`, {
      includeInNetWorth: true,
      version: 1,
    });
    expect(counted.status).toBe(200);
    expect((await netWorth(api)).estimated).toBe('50000000.0000');
  });
});

describe('net worth: archiving', () => {
  it('keeps a sold asset in the months before it was archived', async () => {
    const { api } = await ctx.onboardedUser();
    const car = await createAsset(api, {
      name: 'Old car',
      category: 'vehicle',
      value: '90000000',
      valuedOn: '2026-09-01',
    });
    const before = await netWorth(api);
    expect(before.history.map((p) => [p.date, p.net])).toEqual([
      ['2026-09-30', '90000000.0000'],
      ['2026-10-31', '90000000.0000'],
      ['2026-11-16', '91000000.0000'],
    ]);

    await api.post(`/api/assets/${car.id}/archive`, { version: 1 });
    const after = await netWorth(api);
    // Past months unchanged; from today it no longer counts.
    expect(after.history.map((p) => [p.date, p.net])).toEqual([
      ['2026-09-30', '90000000.0000'],
      ['2026-10-31', '90000000.0000'],
      ['2026-11-16', '1000000.0000'],
    ]);
    expect(after.change.month).toEqual({ amount: '-89000000.0000', from: '2026-10-31' });
    expect(after.groups.map((g) => g.key)).toEqual(['cash']);
    expect(after.estimated).toBe('0.0000');
  });
});

describe('net worth: double counting', () => {
  it('refuses an asset named like an account, and an account named like an asset', async () => {
    const { api } = await ctx.onboardedUser();
    const twin = await api.post('/api/assets', {
      name: 'bca payroll',
      category: 'other',
      value: '1000000',
      valuedOn: '2026-11-16',
    });
    expect(twin.status).toBe(409);
    expect(twin.body.error.details[0]).toMatchObject({ path: 'name' });
    expect(twin.body.error.message).toContain('“BCA Payroll” is already an account');

    const house = await createAsset(api, { name: 'House', value: '900000000' });
    const account = await api.post('/api/accounts', {
      name: 'HOUSE',
      kind: 'other_asset',
      openingBalance: '900000000',
    });
    expect(account.status).toBe(409);
    expect(account.body.error.details[0]).toMatchObject({ path: 'name' });

    const duplicate = await api.post('/api/assets', {
      name: 'House',
      category: 'real_estate',
      value: '1',
      valuedOn: '2026-11-16',
    });
    expect(duplicate.status).toBe(409);

    // Moved into an account instead: archive the estimate, then the account may take the name…
    await api.post(`/api/assets/${house.id}/archive`, { version: 1 });
    const moved = await api.post('/api/accounts', {
      name: 'House',
      kind: 'other_asset',
      openingBalance: '900000000',
    });
    expect(moved.status).toBe(201);
    // …and the estimate can't come back while the account counts it.
    const restore = await api.post(`/api/assets/${house.id}/unarchive`, { version: 2 });
    expect(restore.status).toBe(409);
    expect((await netWorth(api)).net).toBe('901000000.0000');

    // The other way round: an archived account can't come back over an active estimate.
    const houseAccount = moved.body.data as AccountDto;
    await api.post(`/api/accounts/${houseAccount.id}/archive`, { version: 1 });
    expect((await api.post(`/api/assets/${house.id}/unarchive`, { version: 2 })).status).toBe(200);
    const back = await api.post(`/api/accounts/${houseAccount.id}/unarchive`, { version: 2 });
    expect(back.status).toBe(409);
    expect((await netWorth(api)).net).toBe('901000000.0000');
  });
});

describe('estimated asset values', () => {
  it('keeps a value history: same-day replaces, future dates and the last value are refused', async () => {
    const { api } = await ctx.onboardedUser();
    const house = await createAsset(api, { name: 'House', value: '900000000' });
    const add = (body: Record<string, unknown>) =>
      api.post(`/api/assets/${house.id}/valuations`, body);

    expect((await add({ value: '950000000', valuedOn: '2026-11-15' })).status).toBe(201);
    const replaced = await created<AssetDetail>(
      await add({ value: '960000000', valuedOn: '2026-11-15', note: 'Agent' }),
    );
    expect(replaced.value).toBe('960000000.0000');
    expect(replaced.valuations.map((v) => [v.valuedOn, v.value, v.note])).toEqual([
      ['2026-11-15', '960000000.0000', 'Agent'],
      ['2026-11-01', '900000000.0000', null],
    ]);

    const future = await add({ value: '1', valuedOn: '2026-11-17' });
    expect(future.status).toBe(400);
    expect(future.body.error.details[0]).toMatchObject({ path: 'valuedOn' });
    expect((await add({ value: '-1', valuedOn: '2026-11-16' })).status).toBe(400);
    expect((await add({ value: '0', valuedOn: '2026-11-16' })).status).toBe(201);

    const latest = (await api.get(`/api/assets/${house.id}`)).body.data as AssetDetail;
    expect(latest).toMatchObject({ value: '0.0000', valuedOn: '2026-11-16' });
    const removed = await api.delete(`/api/assets/valuations/${latest.valuations[0]!.id}`);
    expect(removed.status).toBe(200);
    expect(removed.body.data.value).toBe('960000000.0000');

    const remaining = (removed.body.data as AssetDetail).valuations;
    await api.delete(`/api/assets/valuations/${remaining[0]!.id}`);
    const last = await api.delete(`/api/assets/valuations/${remaining[1]!.id}`);
    expect(last.status).toBe(409);
  });

  it('edits with optimistic locking and deletes with its history', async () => {
    const { api } = await ctx.onboardedUser();
    const car = await createAsset(api, { name: 'Car', category: 'vehicle', value: '150000000' });
    const renamed = await api.patch(`/api/assets/${car.id}`, {
      name: 'Toyota Avanza',
      notes: 'Bought 2022',
      version: 1,
    });
    expect(renamed.body.data).toMatchObject({ name: 'Toyota Avanza', version: 2 });
    const stale = await api.patch(`/api/assets/${car.id}`, { name: 'Avanza', version: 1 });
    expect(stale.status).toBe(409);
    const currency = await api.patch(`/api/assets/${car.id}`, { currency: 'USD', version: 2 });
    expect(currency.status).toBe(400); // fixed once created

    expect((await api.delete(`/api/assets/${car.id}`)).status).toBe(204);
    expect((await api.get(`/api/assets/${car.id}`)).status).toBe(404);
    const { rows } = await ctx.testDb.client.query<{ n: number }>(
      'select count(*)::int as n from app.asset_valuations where asset_id = $1',
      [car.id],
    );
    expect(rows[0]!.n).toBe(0);
  });

  it('keeps each person’s assets private', async () => {
    const owner = await ctx.onboardedUser();
    const other = await ctx.onboardedUser();
    const house = await createAsset(owner.api, { name: 'House', value: '900000000' });
    const id = house.id;
    const valuationId = house.valuations[0]!.id;

    expect((await other.api.get(`/api/assets/${id}`)).status).toBe(404);
    expect((await other.api.patch(`/api/assets/${id}`, { name: 'Mine', version: 1 })).status).toBe(
      404,
    );
    expect(
      (await other.api.post(`/api/assets/${id}/valuations`, { value: '1', valuedOn: '2026-11-16' }))
        .status,
    ).toBe(404);
    expect((await other.api.delete(`/api/assets/valuations/${valuationId}`)).status).toBe(404);
    expect((await other.api.delete(`/api/assets/${id}`)).status).toBe(404);
    expect((await other.api.get('/api/assets')).body.data).toEqual([]);
    expect((await netWorth(other.api)).estimated).toBe('0.0000');
    expect((await netWorth(owner.api)).estimated).toBe('900000000.0000');
  });

  it('validates input', async () => {
    const { api } = await ctx.onboardedUser();
    const bad = await api.post('/api/assets', {
      name: '',
      category: 'yacht',
      value: 'lots',
      valuedOn: 'yesterday',
    });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details.map((d: { path: string }) => d.path).sort()).toEqual([
      'category',
      'name',
      'value',
      'valuedOn',
    ]);
  });
});
