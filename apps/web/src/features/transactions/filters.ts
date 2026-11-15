import {
  DATE_PRESETS,
  TRANSACTION_SORTS,
  TRANSACTION_TYPES,
  isoDateSchema,
  presetRange,
  type DatePreset,
  type TransactionSort,
  type TransactionType,
} from '@monvora/shared';
import type { FormatContext } from '../me/api';
import type { TransactionFilters } from './api';

export const PERIODS = [...DATE_PRESETS, 'all', 'custom'] as const;
export type Period = (typeof PERIODS)[number];

export const PERIOD_LABELS: Record<Period, string> = {
  week: 'This week',
  month: 'This month',
  last_month: 'Last month',
  year: 'This year',
  all: 'All time',
  custom: 'Custom range',
};

export const SORT_LABELS: Record<TransactionSort, string> = {
  date_desc: 'Newest first',
  date_asc: 'Oldest first',
  amount_desc: 'Largest first',
  amount_asc: 'Smallest first',
};

export const TYPE_FILTER_LABELS: Record<TransactionType, string> = {
  income: 'Income',
  expense: 'Expenses',
  transfer: 'Transfers',
};

/** What the Transactions page shows, as kept in the URL. */
export interface ViewState {
  period: Period;
  from: string;
  to: string;
  type: TransactionType | null;
  accountId: string | null;
  categoryId: string | null;
  q: string;
  sort: TransactionSort;
}

const oneOf = <T extends string>(list: readonly T[], value: string | null, fallback: T): T =>
  value && (list as readonly string[]).includes(value) ? (value as T) : fallback;

const uuidLike = (value: string | null) => (value && /^[0-9a-f-]{36}$/i.test(value) ? value : null);

const dateOr = (value: string | null) =>
  value && isoDateSchema.safeParse(value).success ? value : '';

export function readViewState(params: URLSearchParams): ViewState {
  return {
    period: oneOf(PERIODS, params.get('period'), 'month'),
    from: dateOr(params.get('from')),
    to: dateOr(params.get('to')),
    type: TRANSACTION_TYPES.find((t) => t === params.get('type')) ?? null,
    accountId: uuidLike(params.get('account')),
    categoryId: uuidLike(params.get('category')),
    q: (params.get('q') ?? '').slice(0, 100),
    sort: oneOf(TRANSACTION_SORTS, params.get('sort'), 'date_desc'),
  };
}

/** Only non-default values go in the URL, so links stay short. */
export function writeViewState(state: ViewState): URLSearchParams {
  const params = new URLSearchParams();
  if (state.period !== 'month') params.set('period', state.period);
  if (state.period === 'custom') {
    if (state.from) params.set('from', state.from);
    if (state.to) params.set('to', state.to);
  }
  if (state.type) params.set('type', state.type);
  if (state.accountId) params.set('account', state.accountId);
  if (state.categoryId) params.set('category', state.categoryId);
  if (state.q.trim()) params.set('q', state.q.trim());
  if (state.sort !== 'date_desc') params.set('sort', state.sort);
  return params;
}

export function isFiltered(state: ViewState): boolean {
  return Boolean(state.type || state.accountId || state.categoryId || state.q.trim());
}

/** The date range a view covers; null bounds mean open-ended. */
export function viewRange(state: ViewState, fmt: FormatContext): { from?: string; to?: string } {
  if (state.period === 'all') return {};
  if (state.period === 'custom')
    return { from: state.from || undefined, to: state.to || undefined };
  return presetRange(state.period as DatePreset, fmt.today, fmt.weekStartsOn);
}

export function toFilters(state: ViewState, fmt: FormatContext): TransactionFilters {
  const range = viewRange(state, fmt);
  return {
    ...range,
    type: state.type ?? undefined,
    accountId: state.accountId ?? undefined,
    categoryId: state.categoryId ?? undefined,
    q: state.q.trim() || undefined,
    sort: state.sort,
  };
}
