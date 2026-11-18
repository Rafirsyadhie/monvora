import { useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Pencil,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { Meter } from 'react-aria-components';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { BUDGET_PERIOD_LABELS, type BudgetDetail, type BudgetPeriodView } from '@monvora/shared';
import { BudgetMeter } from '@/components/money/budget-meter';
import { MoneyText } from '@/components/money/money-text';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { InlineAlert, Skeleton, Tag } from '@/components/ui/feedback';
import { useToast } from '@/components/ui/toast';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useFormat } from '../me/api';
import { useTransactions } from '../transactions/api';
import { TransactionLedger } from '../transactions/transaction-ledger';
import { useBudget, useDeleteBudget, useSetBudgetArchived } from './api';
import { BudgetFormDialog } from './budget-form';
import { categoryNames, periodLabel } from './budget-labels';
import { useDocumentTitle } from '@/lib/document-title';

export function BudgetDetailPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const date = params.get('date') ?? undefined;
  const budget = useBudget(id, date);
  useDocumentTitle(budget.data?.name ?? 'Budget');
  return (
    <main className="mx-auto w-full max-w-4xl animate-page-in px-4 pb-28 pt-6 sm:px-6 lg:pb-16 lg:pt-10">
      <TextLink href="/app/budgets" className="inline-flex items-center gap-1.5 text-[13px]">
        <ArrowLeft aria-hidden className="size-3.5" strokeWidth={2} />
        Budgets
      </TextLink>
      {budget.isPending && (
        <div className="mt-6 flex flex-col gap-3" aria-busy="true" aria-label="Loading budget">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-64" />
          <Skeleton className="mt-6 h-16 w-full" />
        </div>
      )}
      {budget.isError &&
        (budget.error instanceof ApiError && budget.error.status === 404 ? (
          <div className="mt-6">
            <h1 tabIndex={-1} className="display text-[28px] leading-[1.15] text-ink outline-none">
              Budget not found
            </h1>
            <p className="mt-1 text-ink-muted">It may have been deleted.</p>
            <ButtonLink href="/app/budgets" variant="secondary" className="mt-4">
              Back to budgets
            </ButtonLink>
          </div>
        ) : (
          <InlineAlert
            tone="danger"
            title="Couldn’t load this budget"
            className="mt-6"
            action={
              <Button
                size="sm"
                variant="secondary"
                onPress={() => void budget.refetch()}
                isPending={budget.isFetching}
              >
                <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
                Retry
              </Button>
            }
          >
            {budget.error.message}
          </InlineAlert>
        ))}
      {budget.data && <Detail budget={budget.data} />}
    </main>
  );
}

function Detail({ budget }: { budget: BudgetDetail }) {
  const fmt = useFormat();
  const toast = useToast();
  const navigate = useNavigate();
  const [, setParams] = useSearchParams();
  const archive = useSetBudgetArchived();
  const remove = useDeleteBudget();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const archived = Boolean(budget.archivedAt);
  const selected = budget.selected;
  const isCurrent = selected.start === budget.current.start;
  const goTo = (start: string | null) =>
    setParams(start && start !== budget.current.start ? { date: start } : {}, { replace: true });

  async function toggleArchive() {
    try {
      const next = await archive.mutateAsync({
        id: budget.id,
        version: budget.version,
        archived: !archived,
      });
      toast({
        message: archived ? `${budget.name} restored.` : `${budget.name} archived.`,
        action: archived
          ? undefined
          : {
              label: 'Undo',
              onAction: () =>
                archive.mutate({ id: next.id, version: next.version, archived: false }),
            },
      });
    } catch (error) {
      toast({ tone: 'danger', message: (error as Error).message });
    }
  }

  return (
    <>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1
            tabIndex={-1}
            className="display flex items-center gap-3 text-[28px] leading-[1.15] text-ink outline-none sm:text-[34px]"
          >
            {budget.name}
            {archived && <Tag>Archived</Tag>}
          </h1>
          <p className="mt-1 text-ink-muted">
            {BUDGET_PERIOD_LABELS[budget.period]} · {categoryNames(budget.categories)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onPress={() => setEditing(true)}>
            <Pencil aria-hidden className="size-3.5" strokeWidth={2} />
            Edit
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onPress={() => void toggleArchive()}
            isPending={archive.isPending}
          >
            {archived ? (
              <ArchiveRestore aria-hidden className="size-3.5" strokeWidth={2} />
            ) : (
              <Archive aria-hidden className="size-3.5" strokeWidth={2} />
            )}
            {archived ? 'Restore' : 'Archive'}
          </Button>
          <Button variant="secondary" size="sm" onPress={() => setConfirmDelete(true)}>
            <Trash2 aria-hidden className="size-3.5" strokeWidth={2} />
            Delete
          </Button>
        </div>
      </div>

      {budget.period !== 'custom' && (
        <nav aria-label="Budget period" className="mt-8 flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            aria-label="Previous period"
            isDisabled={!budget.previous}
            onPress={() => goTo(budget.previous?.start ?? null)}
          >
            <ChevronLeft aria-hidden className="size-4" strokeWidth={2} />
          </Button>
          <p className="min-w-36 text-center font-medium text-ink" aria-live="polite">
            {periodLabel(budget.period, selected, fmt.dateLocale)}
          </p>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Next period"
            isDisabled={!budget.next}
            onPress={() => goTo(budget.next?.start ?? null)}
          >
            <ChevronRight aria-hidden className="size-4" strokeWidth={2} />
          </Button>
          {!isCurrent && (
            <Button variant="ghost" size="sm" onPress={() => goTo(null)}>
              Back to current
            </Button>
          )}
        </nav>
      )}

      <section aria-label="Period summary" className={budget.period === 'custom' ? 'mt-8' : 'mt-4'}>
        <BudgetMeter
          name={
            budget.period === 'custom'
              ? periodLabel(budget.period, selected, fmt.dateLocale)
              : isCurrent
                ? `This ${budget.period}`
                : periodLabel(budget.period, selected, fmt.dateLocale)
          }
          spent={selected.spent}
          limit={selected.limit}
          remaining={selected.remaining}
          currency={budget.currency}
          locale={fmt.locale}
          elapsed={selected.elapsed}
          daysLeft={selected.daysLeft}
          status={selected.status}
          state={selected.state}
        />
        <PeriodFigures budget={budget} period={selected} />
      </section>

      <PeriodTransactions budget={budget} period={selected} />

      {budget.period !== 'custom' && budget.history.length > 1 && (
        <section aria-labelledby="budget-history" className="mt-10">
          <h2 id="budget-history" className="mb-2 display text-[20px] leading-tight text-ink">
            History
          </h2>
          <ul className="border-t border-line-strong">
            {budget.history.map((h) => (
              <HistoryRow
                key={h.start}
                budget={budget}
                period={h}
                isSelected={h.start === selected.start}
                onSelect={() => goTo(h.start)}
              />
            ))}
          </ul>
        </section>
      )}

      {budget.limits.length > 1 && (
        <section aria-labelledby="budget-limits" className="mt-10 max-w-md">
          <h2 id="budget-limits" className="mb-2 display text-[20px] leading-tight text-ink">
            Limit changes
          </h2>
          <dl className="border-t border-line-strong">
            {budget.limits.map((l) => (
              <div
                key={l.effectiveFrom}
                className="flex items-baseline justify-between gap-4 border-b border-line py-2.5"
              >
                <dt className="text-ink-muted">
                  From{' '}
                  {periodLabel(
                    budget.period,
                    { start: l.effectiveFrom, end: l.effectiveFrom },
                    fmt.dateLocale,
                  )}
                </dt>
                <dd className="font-medium">
                  <MoneyText amount={l.amount} currency={budget.currency} locale={fmt.locale} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <BudgetFormDialog isOpen={editing} onOpenChange={setEditing} budget={budget} />
      <ConfirmDialog
        isOpen={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${budget.name}?`}
        confirmLabel="Delete budget"
        isPending={remove.isPending}
        onConfirm={async () => {
          try {
            await remove.mutateAsync(budget.id);
            toast({ message: `${budget.name} deleted.` });
            navigate('/app/budgets', { replace: true });
          } catch (error) {
            setConfirmDelete(false);
            toast({ tone: 'danger', message: (error as Error).message });
          }
        }}
      >
        Its limits and history go with it. Your transactions stay as they are. Archive it instead to
        keep the history.
      </ConfirmDialog>
    </>
  );
}

function PeriodFigures({ budget, period }: { budget: BudgetDetail; period: BudgetPeriodView }) {
  const fmt = useFormat();
  const money = { currency: budget.currency, locale: fmt.locale };
  const over = period.remaining.startsWith('-');
  const projectedOver =
    period.projected !== null && Number(period.projected) > Number(period.limit);
  const items: { label: string; value: React.ReactNode; note?: React.ReactNode }[] = [
    { label: 'Limit', value: <MoneyText amount={period.limit} {...money} /> },
    {
      label: 'Spent',
      value: <MoneyText amount={period.spent} {...money} />,
      note: `${period.transactionCount} ${period.transactionCount === 1 ? 'transaction' : 'transactions'}`,
    },
    {
      label: over ? 'Over by' : 'Left',
      value: (
        <MoneyText
          amount={period.remaining.replace(/^-/, '')}
          tone={over ? 'negative' : 'plain'}
          {...money}
        />
      ),
    },
  ];
  if (period.state === 'current' && period.dailyAllowance) {
    items.push({
      label: 'Per day',
      value: <MoneyText amount={period.dailyAllowance} {...money} />,
      note: `for the ${period.daysLeft === 1 ? 'last day' : `${period.daysLeft} days left`}`,
    });
  }
  return (
    <>
      <dl
        className={cn(
          'mt-6 grid grid-cols-2 border-t border-line-strong',
          items.length === 4 ? 'sm:grid-cols-4' : 'sm:grid-cols-3',
        )}
      >
        {items.map((item) => (
          <div key={item.label} className="border-b border-line py-3 pr-4">
            <dt className="text-xs text-ink-muted">{item.label}</dt>
            <dd className="mt-0.5 text-base font-semibold tracking-tight">{item.value}</dd>
            {item.note && <dd className="text-xs text-ink-muted">{item.note}</dd>}
          </div>
        ))}
      </dl>
      {period.state === 'current' && period.projected && Number(period.spent) > 0 && !over && (
        <p className={cn('mt-3 text-[13px]', projectedOver ? 'text-warning' : 'text-ink-muted')}>
          At this pace you’ll spend about{' '}
          <MoneyText amount={period.projected} {...money} className="font-medium" /> by the end
          {projectedOver ? ', more than the limit.' : '.'}
        </p>
      )}
    </>
  );
}

function PeriodTransactions({
  budget,
  period,
}: {
  budget: BudgetDetail;
  period: BudgetPeriodView;
}) {
  const query = useTransactions({
    budgetId: budget.id,
    from: period.start,
    to: period.end,
    sort: 'date_desc',
  });
  const transactions = query.data?.pages.flatMap((p) => p.transactions) ?? [];
  return (
    <section aria-labelledby="budget-transactions" className="mt-10">
      <h2 id="budget-transactions" className="mb-3 display text-[20px] leading-tight text-ink">
        Spending in this period
      </h2>
      {query.isPending && (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading transactions">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      )}
      {query.isError && (
        <InlineAlert
          tone="danger"
          title="Couldn’t load transactions"
          action={
            <Button size="sm" variant="secondary" onPress={() => void query.refetch()}>
              <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
              Retry
            </Button>
          }
        >
          {query.error.message}
        </InlineAlert>
      )}
      {query.isSuccess && transactions.length === 0 && (
        <p className="border-t border-line-strong py-6 text-ink-muted">
          Nothing spent in these categories during this period.
        </p>
      )}
      {transactions.length > 0 && (
        <>
          <TransactionLedger label="Budget transactions" transactions={transactions} />
          {query.hasNextPage && (
            <div className="mt-4 flex justify-center">
              <Button
                variant="secondary"
                onPress={() => void query.fetchNextPage()}
                isPending={query.isFetchingNextPage}
              >
                Show more
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function HistoryRow({
  budget,
  period,
  isSelected,
  onSelect,
}: {
  budget: BudgetDetail;
  period: BudgetPeriodView;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const fmt = useFormat();
  const label = periodLabel(budget.period, period, fmt.dateLocale);
  const used = Number(period.spent) / Number(period.limit);
  const over = period.status === 'over';
  return (
    <li className="border-b border-line">
      <button
        type="button"
        onClick={onSelect}
        aria-current={isSelected ? 'true' : undefined}
        className={cn(
          '-mx-2 grid w-[calc(100%+1rem)] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 rounded-control px-2 py-2.5 text-left outline-none transition-colors duration-150 hover:bg-sunken focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand sm:grid-cols-[10rem_minmax(0,1fr)_auto]',
          isSelected && 'bg-sunken',
        )}
      >
        <span className="font-medium text-ink">
          {label}
          {period.state === 'current' && <span className="font-normal text-ink-muted"> · now</span>}
        </span>
        <span className="figures text-right text-[13px] sm:order-last">
          <MoneyText amount={period.spent} currency={budget.currency} locale={fmt.locale} />
          <span className="text-ink-muted">
            {' '}
            of{' '}
            <MoneyText
              amount={period.limit}
              currency={budget.currency}
              locale={fmt.locale}
              tone="muted"
            />
          </span>
          {over && <span className="ml-2 text-xs text-negative">Over</span>}
        </span>
        <Meter
          value={Math.min(used, 1) * 100}
          aria-label={`${label}: ${Math.round(used * 100)}% used`}
          className="col-span-2 sm:col-span-1"
        >
          <div className="h-1 bg-sunken">
            <div
              className={cn('mark-grow h-full', over ? 'bg-negative' : 'bg-ink-subtle')}
              style={{ width: `${Math.min(used, 1) * 100}%` }}
            />
          </div>
        </Meter>
      </button>
    </li>
  );
}
