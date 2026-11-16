import { useEffect, useEffectEvent, useState } from 'react';
import { Plus, RotateCw, Search, X } from 'lucide-react';
import {
  Button as AriaButton,
  Header,
  Input,
  Label,
  ListBoxSection,
  SearchField,
} from 'react-aria-components';
import { useSearchParams } from 'react-router';
import {
  TRANSACTION_SORTS,
  TRANSACTION_TYPES,
  type TransactionList,
  type TransactionTotals,
} from '@monvora/shared';
import { MoneyText } from '@/components/money/money-text';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { InlineAlert, Skeleton } from '@/components/ui/feedback';
import { inputClass } from '@/components/ui/field';
import { Select, SelectItem } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/cn';
import { formatDate, formatRange } from '@/lib/dates';
import { useAccounts } from '../accounts/api';
import { useCategories } from '../categories/api';
import { categoryOptions } from '../categories/category-options';
import { useFormat } from '../me/api';
import { Page } from '../shell/app-shell';
import { useConvertMissing, useTransactions } from './api';
import {
  PERIOD_LABELS,
  PERIODS,
  SORT_LABELS,
  TYPE_FILTER_LABELS,
  isFiltered,
  readViewState,
  toFilters,
  viewRange,
  writeViewState,
  type Period,
  type ViewState,
} from './filters';
import { useTransactionDialog } from './transaction-dialog-context';
import { TransactionLedger } from './transaction-ledger';

export function TransactionsPage() {
  const fmt = useFormat();
  const dialog = useTransactionDialog();
  const [params, setParams] = useSearchParams();
  const view = readViewState(params);
  const setView = (patch: Partial<ViewState>) =>
    setParams(writeViewState({ ...view, ...patch }), { replace: true });

  const rangeInvalid =
    view.period === 'custom' && Boolean(view.from && view.to && view.from > view.to);
  const filters = toFilters(view, fmt);
  const query = useTransactions(filters, { enabled: !rangeInvalid });
  const range = viewRange(view, fmt);

  const description =
    range.from && range.to
      ? formatRange(range.from, range.to, fmt.dateLocale)
      : range.from
        ? `From ${formatDate(range.from, fmt.dateLocale)}`
        : range.to
          ? `Until ${formatDate(range.to, fmt.dateLocale)}`
          : 'All time';

  return (
    <Page
      title="Transactions"
      description={description}
      wide
      actions={
        <Button
          variant="primary"
          onPress={() => dialog.openNew({ accountId: view.accountId ?? undefined })}
        >
          <Plus aria-hidden className="size-4" strokeWidth={2} />
          New transaction
        </Button>
      }
    >
      <FilterBar view={view} setView={setView} rangeInvalid={rangeInvalid} />
      <Results
        query={query}
        view={view}
        setView={setView}
        onNew={() => dialog.openNew({ accountId: view.accountId ?? undefined })}
      />
    </Page>
  );
}

function FilterBar({
  view,
  setView,
  rangeInvalid,
}: {
  view: ViewState;
  setView: (patch: Partial<ViewState>) => void;
  rangeInvalid: boolean;
}) {
  const accounts = useAccounts({ includeArchived: true });
  const categories = useCategories({ includeArchived: true });
  const allCategoryIds = categories.data?.map((c) => c.id) ?? [];
  const [q, setQ] = useState(view.q);
  // When the URL changes from elsewhere (Clear filters, a link), follow it.
  const [urlQ, setUrlQ] = useState(view.q);
  if (view.q !== urlQ) {
    setUrlQ(view.q);
    if (view.q !== q.trim()) setQ(view.q);
  }

  // Search applies after a short pause in typing.
  const applySearch = useEffectEvent((text: string) => setView({ q: text }));
  useEffect(() => {
    if (q.trim() === view.q) return;
    const timer = window.setTimeout(() => applySearch(q), 300);
    return () => window.clearTimeout(timer);
  }, [q, view.q]);

  const selectClass = 'min-w-0';
  return (
    <div className="mb-6 flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-[minmax(0,1.5fr)_repeat(5,minmax(0,1fr))]">
        <SearchField
          value={q}
          onChange={setQ}
          onClear={() => setView({ q: '' })}
          className="group relative col-span-2 flex min-w-0 flex-col lg:col-span-1"
        >
          <Label className="sr-only">Search transactions</Label>
          <Search
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-subtle"
            strokeWidth={1.75}
          />
          <Input
            placeholder="Search"
            maxLength={100}
            className={cn(inputClass, 'pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden')}
          />
          <AriaButton
            aria-label="Clear search"
            className="absolute right-1 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-control text-ink-muted outline-none group-data-empty:hidden data-hovered:bg-sunken data-focus-visible:outline-2 data-focus-visible:outline-brand"
          >
            <X aria-hidden className="size-3.5" strokeWidth={2} />
          </AriaButton>
        </SearchField>
        <Select
          label="Period"
          hideLabel
          className={selectClass}
          selectedKey={view.period}
          onSelectionChange={(key) => key && setView({ period: String(key) as Period })}
        >
          {PERIODS.map((p) => (
            <SelectItem key={p} id={p}>
              {PERIOD_LABELS[p]}
            </SelectItem>
          ))}
        </Select>
        <Select
          label="Type"
          hideLabel
          className={selectClass}
          selectedKey={view.type ?? 'all'}
          onSelectionChange={(key) =>
            key && setView({ type: key === 'all' ? null : (String(key) as ViewState['type']) })
          }
        >
          <SelectItem id="all">All types</SelectItem>
          {TRANSACTION_TYPES.map((t) => (
            <SelectItem key={t} id={t}>
              {TYPE_FILTER_LABELS[t]}
            </SelectItem>
          ))}
        </Select>
        <Select
          label="Account"
          hideLabel
          className={selectClass}
          selectedKey={view.accountId ?? 'all'}
          onSelectionChange={(key) =>
            key && setView({ accountId: key === 'all' ? null : String(key) })
          }
        >
          <SelectItem id="all">All accounts</SelectItem>
          {(accounts.data?.accounts ?? []).map((a) => (
            <SelectItem key={a.id} id={a.id} textValue={a.name}>
              {a.archivedAt ? `${a.name} (archived)` : a.name}
            </SelectItem>
          ))}
        </Select>
        <Select
          label="Category"
          hideLabel
          className={selectClass}
          selectedKey={view.categoryId ?? 'all'}
          onSelectionChange={(key) =>
            key && setView({ categoryId: key === 'all' ? null : String(key) })
          }
        >
          <SelectItem id="all">All categories</SelectItem>
          {(['expense', 'income'] as const).map((kind) => (
            <ListBoxSection key={kind}>
              <Header className="px-2.5 pb-1 pt-2.5 text-xs text-ink-subtle">
                {kind === 'expense' ? 'Expenses' : 'Income'}
              </Header>
              {categoryOptions(categories.data ?? [], kind, allCategoryIds).map((o) => (
                <SelectItem key={o.id} id={o.id} textValue={o.label}>
                  {o.archived ? `${o.label} (archived)` : o.label}
                </SelectItem>
              ))}
            </ListBoxSection>
          ))}
        </Select>
        <Select
          label="Sort"
          hideLabel
          className={cn(selectClass, 'col-span-2 lg:col-span-1')}
          selectedKey={view.sort}
          onSelectionChange={(key) => key && setView({ sort: String(key) as ViewState['sort'] })}
        >
          {TRANSACTION_SORTS.map((s) => (
            <SelectItem key={s} id={s}>
              {SORT_LABELS[s]}
            </SelectItem>
          ))}
        </Select>
      </div>
      {view.period === 'custom' && (
        <div className="grid max-w-md gap-3 sm:grid-cols-2">
          <DateField label="From" value={view.from} onChange={(from) => setView({ from })} />
          <DateField
            label="To"
            value={view.to}
            onChange={(to) => setView({ to })}
            errorMessage={rangeInvalid ? 'The end date is before the start.' : undefined}
          />
        </div>
      )}
    </div>
  );
}

function Results({
  query,
  view,
  setView,
  onNew,
}: {
  query: ReturnType<typeof useTransactions>;
  view: ViewState;
  setView: (patch: Partial<ViewState>) => void;
  onNew: () => void;
}) {
  const clearFilters = () => setView({ type: null, accountId: null, categoryId: null, q: '' });

  if (query.isPending) {
    if (query.fetchStatus === 'idle') return null; // Disabled: invalid custom range.
    return (
      <div aria-busy="true" aria-label="Loading transactions">
        <Skeleton className="h-16 w-full" />
        <div className="mt-6 flex flex-col gap-3">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      </div>
    );
  }
  if (query.isError) {
    return (
      <InlineAlert
        tone="danger"
        title="Couldn’t load transactions"
        action={
          <Button
            size="sm"
            variant="secondary"
            onPress={() => void query.refetch()}
            isPending={query.isFetching}
          >
            <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
            Retry
          </Button>
        }
      >
        {query.error.message}
      </InlineAlert>
    );
  }

  const pages: TransactionList[] = query.data.pages;
  const totals = pages[0]!.totals;
  const transactions = pages.flatMap((p) => p.transactions);
  const dayNets = Object.assign({}, ...pages.map((p) => p.dayNets)) as Record<string, string>;
  const filtered = isFiltered(view);

  if (transactions.length === 0) {
    return (
      <div className="border-t border-line-strong py-10 text-center">
        {filtered ? (
          <>
            <p className="font-medium text-ink">Nothing matches these filters</p>
            <p className="mt-1 text-ink-muted">Try a different search, or widen the period.</p>
            <Button variant="secondary" className="mt-4" onPress={clearFilters}>
              Clear filters
            </Button>
          </>
        ) : view.period === 'all' ? (
          <>
            <p className="font-medium text-ink">No transactions yet</p>
            <p className="mx-auto mt-1 max-w-sm text-ink-muted">
              Record income, spending and transfers to see where your money goes.
            </p>
            <Button variant="primary" className="mt-4" onPress={onNew}>
              <Plus aria-hidden className="size-4" strokeWidth={2} />
              Add your first transaction
            </Button>
          </>
        ) : (
          <>
            <p className="font-medium text-ink">No transactions in this period</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Button variant="primary" onPress={onNew}>
                <Plus aria-hidden className="size-4" strokeWidth={2} />
                New transaction
              </Button>
              <Button variant="secondary" onPress={() => setView({ period: 'all' })}>
                Show all time
              </Button>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <>
      <Totals totals={totals} />
      <div className="mt-6">
        <TransactionLedger
          label="Transactions"
          transactions={transactions}
          dayNets={dayNets}
          grouped={view.sort.startsWith('date')}
          perspectiveAccountId={view.accountId ?? undefined}
        />
      </div>
      <div className="mt-6 flex flex-col items-center gap-2 text-xs text-ink-muted">
        <p>
          Showing {transactions.length} of {totals.count}
        </p>
        {query.hasNextPage && (
          <Button
            variant="secondary"
            onPress={() => void query.fetchNextPage()}
            isPending={query.isFetchingNextPage}
          >
            Show more
          </Button>
        )}
        {filtered && (
          <Button variant="ghost" size="sm" onPress={clearFilters}>
            Clear filters
          </Button>
        )}
      </div>
    </>
  );
}

/** Money in, money out and net for everything the filters match (not just this page). */
function Totals({ totals }: { totals: TransactionTotals }) {
  const fmt = useFormat();
  const toast = useToast();
  const convert = useConvertMissing();
  const money = { currency: totals.currency, locale: fmt.locale };
  const items = [
    {
      label: 'Money in',
      value: <MoneyText amount={totals.income} sign="always" tone="positive" {...money} />,
    },
    { label: 'Money out', value: <MoneyText amount={`-${totals.expenses}`} {...money} /> },
    { label: 'Net', value: <MoneyText amount={totals.net} {...money} /> },
  ];
  const movements = totals.count - totals.transferCount;
  return (
    <section aria-label="Totals">
      <dl className="grid border-y border-line-strong sm:grid-cols-3 sm:divide-x sm:divide-line">
        {items.map((item) => (
          <div
            key={item.label}
            className="flex items-baseline justify-between gap-4 border-b border-line py-2.5 last:border-b-0 sm:flex-col sm:gap-1 sm:border-b-0 sm:px-4 sm:py-3 sm:first:pl-0"
          >
            <dt className="text-ink-muted">{item.label}</dt>
            <dd className="text-base font-semibold tracking-tight sm:text-lg">{item.value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-ink-muted">
        {movements} {movements === 1 ? 'transaction' : 'transactions'}
        {totals.transferCount > 0 && (
          <>
            {' '}
            · {totals.transferCount} {totals.transferCount === 1 ? 'transfer' : 'transfers'}, not
            counted as income or spending
          </>
        )}
        {totals.unconvertedCount > 0 && (
          <>
            {' '}
            · {totals.unconvertedCount} without an exchange rate yet, left out of totals{' '}
            <Button
              variant="ghost"
              size="sm"
              className="-my-1 ml-1"
              isPending={convert.isPending}
              onPress={async () => {
                try {
                  const result = await convert.mutateAsync();
                  toast({
                    message:
                      result.converted > 0
                        ? `Converted ${result.converted} ${result.converted === 1 ? 'transaction' : 'transactions'}.`
                        : 'Still no exchange rate available. Try again later.',
                    tone: result.converted > 0 ? 'success' : 'danger',
                  });
                } catch (error) {
                  toast({ tone: 'danger', message: (error as Error).message });
                }
              }}
            >
              Convert now
            </Button>
          </>
        )}
      </p>
    </section>
  );
}
