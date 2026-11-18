import { useState } from 'react';
import { Plus, RotateCw } from 'lucide-react';
import { Link } from 'react-router';
import { type BudgetDto, type BudgetPeriod, type MonthlyBudgetSummary } from '@monvora/shared';
import { cardRowClass } from '@/components/ui/card-link';
import { cn } from '@/lib/cn';
import { BudgetMeter } from '@/components/money/budget-meter';
import { MoneyText } from '@/components/money/money-text';
import { Button } from '@/components/ui/button';
import { InlineAlert, Skeleton } from '@/components/ui/feedback';
import { useFormat } from '../me/api';
import { Page } from '../shell/app-shell';
import { useBudgets } from './api';
import { BudgetFormDialog } from './budget-form';
import { categoryNames, periodLabel } from './budget-labels';

/** Monthly first: the most common budget. */
const GROUP_ORDER: BudgetPeriod[] = ['month', 'week', 'year', 'custom'];

const GROUP_TITLES: Record<BudgetPeriod, string> = {
  month: 'Monthly',
  week: 'Weekly',
  year: 'Yearly',
  custom: 'One-off',
};

export function BudgetsPage() {
  const [showArchived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const budgets = useBudgets({ includeArchived: showArchived });

  return (
    <Page
      title="Budgets"
      description="Spending limits by category, with a pace marker for today."
      actions={
        <Button variant="primary" onPress={() => setCreating(true)}>
          <Plus aria-hidden className="size-4" strokeWidth={2} />
          New budget
        </Button>
      }
    >
      {budgets.isPending && (
        <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading budgets">
          <Skeleton className="h-16 w-full" />
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      )}
      {budgets.isError && (
        <InlineAlert
          tone="danger"
          title="Couldn’t load budgets"
          action={
            <Button
              size="sm"
              variant="secondary"
              onPress={() => void budgets.refetch()}
              isPending={budgets.isFetching}
            >
              <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
              Retry
            </Button>
          }
        >
          {budgets.error.message}
        </InlineAlert>
      )}
      {budgets.data && (
        <BudgetOverview
          budgets={budgets.data.budgets}
          monthly={budgets.data.monthly}
          showArchived={showArchived}
          onToggleArchived={() => setShowArchived((v) => !v)}
          onCreate={() => setCreating(true)}
        />
      )}
      <BudgetFormDialog isOpen={creating} onOpenChange={setCreating} />
    </Page>
  );
}

function BudgetOverview({
  budgets,
  monthly,
  showArchived,
  onToggleArchived,
  onCreate,
}: {
  budgets: BudgetDto[];
  monthly: MonthlyBudgetSummary | null;
  showArchived: boolean;
  onToggleArchived: () => void;
  onCreate: () => void;
}) {
  const fmt = useFormat();
  const active = budgets.filter((b) => !b.archivedAt);
  const archived = budgets.filter((b) => b.archivedAt);

  if (budgets.length === 0) {
    return (
      <div className="border-t border-line-strong py-10 text-center">
        <p className="font-medium text-ink">No budgets yet</p>
        <p className="mx-auto mt-1 max-w-sm text-ink-muted">
          Set a limit for groceries, eating out or anything else. Monvora tracks it against your
          transactions and warns you before you go over.
        </p>
        <Button variant="primary" className="mt-4" onPress={onCreate}>
          <Plus aria-hidden className="size-4" strokeWidth={2} />
          Create a budget
        </Button>
        {!showArchived && (
          <Button variant="ghost" size="sm" className="mt-2" onPress={onToggleArchived}>
            Show archived
          </Button>
        )}
      </div>
    );
  }

  const live = active.filter((b) => b.current.state === 'current');
  const over = live.filter((b) => b.current.status === 'over');
  const near = live.filter((b) => b.current.status === 'near_limit');
  const fast = live.filter((b) => b.current.status === 'spending_fast');

  return (
    <div className="flex flex-col gap-8">
      {(over.length > 0 || near.length > 0 || fast.length > 0) && (
        <div className="flex flex-col gap-2">
          {over.length > 0 && (
            <InlineAlert
              tone="danger"
              title={over.length === 1 ? 'Over budget' : `${over.length} budgets over`}
            >
              {over.map((b, i) => (
                <span key={b.id}>
                  {i > 0 && ', '}
                  <Link
                    to={`/app/budgets/${b.id}`}
                    className="font-medium underline-offset-2 hover:underline"
                  >
                    {b.name}
                  </Link>{' '}
                  by{' '}
                  <MoneyText
                    amount={b.current.remaining.slice(1)}
                    currency={b.currency}
                    locale={fmt.locale}
                  />
                </span>
              ))}
            </InlineAlert>
          )}
          {(near.length > 0 || fast.length > 0) && (
            <InlineAlert tone="warning" title="Worth a look">
              {[
                ...near.map((b) => `${b.name} is near its limit`),
                ...fast.map((b) => `${b.name} is ahead of pace`),
              ].join(' · ')}
            </InlineAlert>
          )}
        </div>
      )}

      {monthly && <MonthlySummary summary={monthly} currency={active[0]!.currency} />}

      {GROUP_ORDER.map((period) => {
        const group = active.filter((b) => b.period === period);
        if (group.length === 0) return null;
        return (
          <section key={period} aria-labelledby={`budgets-${period}`}>
            <h2 id={`budgets-${period}`} className="mb-1 text-xs font-medium text-ink-muted">
              {GROUP_TITLES[period]}
            </h2>
            <ul className="border-t border-line-strong">
              {group.map((b) => (
                <BudgetRow key={b.id} budget={b} />
              ))}
            </ul>
          </section>
        );
      })}

      {showArchived && archived.length > 0 && (
        <section aria-labelledby="budgets-archived">
          <h2 id="budgets-archived" className="mb-1 text-xs font-medium text-ink-muted">
            Archived
          </h2>
          <ul className="border-t border-line-strong opacity-80">
            {archived.map((b) => (
              <BudgetRow key={b.id} budget={b} />
            ))}
          </ul>
        </section>
      )}
      <div>
        <Button variant="ghost" size="sm" onPress={onToggleArchived}>
          {showArchived ? 'Hide archived' : 'Show archived'}
        </Button>
      </div>
    </div>
  );
}

function BudgetRow({ budget }: { budget: BudgetDto }) {
  const fmt = useFormat();
  const c = budget.current;
  return (
    <li className="border-b border-line">
      <div className={cn(cardRowClass, 'py-3.5')}>
        <BudgetMeter
          href={`/app/budgets/${budget.id}`}
          name={budget.name}
          subtitle={
            budget.period === 'custom' || c.state !== 'current'
              ? `${periodLabel(budget.period, c, fmt.dateLocale)} · ${categoryNames(budget.categories)}`
              : categoryNames(budget.categories)
          }
          spent={c.spent}
          limit={c.limit}
          remaining={c.remaining}
          currency={budget.currency}
          locale={fmt.locale}
          elapsed={c.elapsed}
          daysLeft={c.daysLeft}
          status={c.status}
          state={c.state}
        />
      </div>
    </li>
  );
}

/** This month across monthly budgets: what's planned, spent and left. */
function MonthlySummary({
  summary,
  currency,
}: {
  summary: MonthlyBudgetSummary;
  currency: BudgetDto['currency'];
}) {
  const fmt = useFormat();
  const { limit, spent, remaining: left } = summary;
  const money = { currency, locale: fmt.locale };
  const items = [
    { label: 'Budgeted', value: <MoneyText amount={limit} {...money} /> },
    { label: 'Spent', value: <MoneyText amount={spent} {...money} /> },
    {
      label: left.startsWith('-') ? 'Over' : 'Left',
      value: (
        <MoneyText
          amount={left.replace(/^-/, '')}
          tone={left.startsWith('-') ? 'negative' : 'plain'}
          {...money}
        />
      ),
    },
  ];
  return (
    <section aria-label="This month">
      <h2 className="mb-1 text-xs font-medium text-ink-muted">
        {periodLabel('month', summary, fmt.dateLocale)} · {summary.count} monthly{' '}
        {summary.count === 1 ? 'budget' : 'budgets'}
      </h2>
      <dl className="grid border-y border-line-strong sm:grid-cols-3 sm:divide-x sm:divide-line">
        {items.map((item) => (
          <div
            key={item.label}
            className="flex items-baseline justify-between gap-4 border-b border-line py-2.5 last:border-b-0 sm:flex-col sm:gap-1 sm:border-b-0 sm:px-4 sm:py-3 sm:first:pl-0"
          >
            <dt className="text-ink-muted">{item.label}</dt>
            <dd className="display text-[22px] leading-tight sm:text-2xl">{item.value}</dd>
          </div>
        ))}
      </dl>
      <MonthlyUse summary={summary} today={fmt.today} />
    </section>
  );
}

/**
 * Share of this month's budgets used, against share of the month gone: the
 * same pace reading as each budget, for all of them. Display only (the
 * figures above are exact); floats only position pixels.
 */
function MonthlyUse({ summary, today }: { summary: MonthlyBudgetSummary; today: string }) {
  const limit = Number(summary.limit);
  if (!(limit > 0)) return null;
  const used = Math.max(Number(summary.spent), 0) / limit;
  const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
  const length = day(summary.end) - day(summary.start) + 1;
  const elapsed = Math.min(Math.max((day(today) - day(summary.start) + 1) / length, 0), 1);
  const over = used > 1;
  return (
    <div className="mt-3">
      <div aria-hidden className="relative h-2 bg-sunken">
        <div
          className={cn('mark-grow h-full', over ? 'bg-negative' : 'bg-brand')}
          style={{ width: `${Math.min(used, 1) * 100}%` }}
        />
        <div
          className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 bg-ink"
          style={{ left: `${elapsed * 100}%` }}
        />
      </div>
      <p className="mt-1.5 text-xs text-ink-muted">
        {Math.round(used * 100)}% of this month’s budgets used, with {Math.round(elapsed * 100)}% of
        the month gone.
      </p>
    </div>
  );
}
