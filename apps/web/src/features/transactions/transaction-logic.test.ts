import { describe, expect, it } from 'vitest';
import type { CategoryDto, TransactionDto } from '@monvora/shared';
import { categoryOptions } from '../categories/category-options';
import type { FormatContext } from '../me/api';
import { toInput } from './api';
import { isFiltered, readViewState, toFilters, writeViewState } from './filters';

const fmt: FormatContext = {
  currency: 'IDR',
  locale: 'en-ID',
  dateLocale: 'en-GB',
  timezone: 'Asia/Jakarta',
  weekStartsOn: 1,
  today: '2026-11-16',
};
const ID = '3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f';

describe('transaction filters in the URL', () => {
  it('defaults to this month, newest first, with nothing in the URL', () => {
    const view = readViewState(new URLSearchParams());
    expect(view).toMatchObject({ period: 'month', sort: 'date_desc', type: null, q: '' });
    expect(writeViewState(view).toString()).toBe('');
    expect(toFilters(view, fmt)).toMatchObject({ from: '2026-11-01', to: '2026-11-30' });
    expect(isFiltered(view)).toBe(false);
  });

  it('round-trips every filter', () => {
    const params = new URLSearchParams(
      `period=custom&from=2026-10-01&to=2026-10-15&type=expense&account=${ID}&category=${ID}&q=pasar&sort=amount_desc`,
    );
    const view = readViewState(params);
    expect(writeViewState(view).toString()).toBe(params.toString());
    expect(toFilters(view, fmt)).toEqual({
      from: '2026-10-01',
      to: '2026-10-15',
      type: 'expense',
      accountId: ID,
      categoryId: ID,
      q: 'pasar',
      sort: 'amount_desc',
    });
    expect(isFiltered(view)).toBe(true);
  });

  it('ignores junk instead of sending it to the API', () => {
    const view = readViewState(
      new URLSearchParams(
        'period=decade&type=refund&account=1%20or%201=1&from=2026-02-30&sort=random',
      ),
    );
    expect(view).toMatchObject({
      period: 'month',
      type: null,
      accountId: null,
      from: '',
      sort: 'date_desc',
    });
  });

  it('uses the user’s week start and open ranges for all time', () => {
    expect(toFilters(readViewState(new URLSearchParams('period=week')), fmt)).toMatchObject({
      from: '2026-11-16',
      to: '2026-11-22',
    });
    const all = toFilters(readViewState(new URLSearchParams('period=all')), fmt);
    expect(all.from).toBeUndefined();
    expect(all.to).toBeUndefined();
  });
});

const category = (over: Partial<CategoryDto>): CategoryDto => ({
  id: over.name ?? 'x',
  name: 'x',
  kind: 'expense',
  parentId: null,
  systemKey: null,
  sortOrder: 0,
  archivedAt: null,
  transactionCount: 0,
  version: 1,
  ...over,
});

describe('category options', () => {
  const list = [
    category({ id: 'food', name: 'Food', sortOrder: 2 }),
    category({ id: 'fresh', name: 'Fresh market', parentId: 'food' }),
    category({ id: 'old', name: 'Old sub', parentId: 'food', archivedAt: '2026-11-01T00:00:00Z' }),
    category({ id: 'bills', name: 'Bills', sortOrder: 1 }),
    category({ id: 'salary', name: 'Salary', kind: 'income' }),
  ];

  it('nests subcategories under their parent, in order, of one kind', () => {
    expect(categoryOptions(list, 'expense').map((o) => o.label)).toEqual([
      'Bills',
      'Food',
      'Food › Fresh market',
    ]);
    expect(categoryOptions(list, 'income').map((o) => o.id)).toEqual(['salary']);
  });

  it('keeps an archived category only when asked', () => {
    const kept = categoryOptions(list, 'expense', ['old']);
    expect(kept.find((o) => o.id === 'old')).toEqual({
      id: 'old',
      label: 'Food › Old sub',
      name: 'Old sub',
      parentId: 'food',
      archived: true,
    });
  });
});

describe('toInput', () => {
  const base: TransactionDto = {
    id: 't1',
    type: 'expense',
    occurredOn: '2026-11-10',
    description: 'Lunch',
    notes: null,
    amount: '50000.0000',
    currency: 'IDR',
    account: { id: 'a1', name: 'BCA', kind: 'bank', currency: 'IDR' },
    counterAccount: null,
    counterAmount: null,
    counterCurrency: null,
    category: { id: 'c1', name: 'Eating out', parentName: null, archived: false },
    baseCurrency: 'IDR',
    baseAmount: '50000.0000',
    fxRate: '1.0000000000',
    fxRateDate: '2026-11-10',
    fxSource: 'identity',
    version: 3,
    createdAt: '2026-11-10T05:00:00.000Z',
  };

  it('rebuilds a create payload (used to undo a delete)', () => {
    expect(toInput(base)).toEqual({
      type: 'expense',
      accountId: 'a1',
      categoryId: 'c1',
      amount: '50000.0000',
      occurredOn: '2026-11-10',
      description: 'Lunch',
      notes: null,
    });
    expect(
      toInput({
        ...base,
        type: 'transfer',
        category: null,
        counterAccount: { id: 'a2', name: 'Wise', kind: 'bank', currency: 'USD' },
        counterCurrency: 'USD',
        counterAmount: '3.1250',
      }),
    ).toEqual({
      type: 'transfer',
      accountId: 'a1',
      counterAccountId: 'a2',
      counterAmount: '3.1250',
      amount: '50000.0000',
      occurredOn: '2026-11-10',
      description: 'Lunch',
      notes: null,
    });
  });
});
