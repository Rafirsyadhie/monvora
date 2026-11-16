import { useState } from 'react';
import { ChevronRight, Plus, RotateCw } from 'lucide-react';
import { Link } from 'react-router';
import type { EarmarkSummary, GoalDto, GoalList } from '@monvora/shared';
import { MoneyText } from '@/components/money/money-text';
import { Button } from '@/components/ui/button';
import { InlineAlert, Skeleton, Tag } from '@/components/ui/feedback';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/dates';
import { useFormat } from '../me/api';
import { Page } from '../shell/app-shell';
import { useGoals } from './api';
import { GoalFormDialog } from './goal-forms';

export function GoalsPage() {
  const [showArchived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const goals = useGoals({ includeArchived: showArchived });
  return (
    <Page
      title="Goals"
      description="Set aside part of what you have for the things you’re saving toward."
      actions={
        <Button variant="primary" onPress={() => setCreating(true)}>
          <Plus aria-hidden className="size-4" strokeWidth={2} />
          New goal
        </Button>
      }
    >
      {goals.isPending && (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading goals">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      )}
      {goals.isError && (
        <InlineAlert
          tone="danger"
          title="Couldn’t load goals"
          action={
            <Button
              size="sm"
              variant="secondary"
              onPress={() => void goals.refetch()}
              isPending={goals.isFetching}
            >
              <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
              Retry
            </Button>
          }
        >
          {goals.error.message}
        </InlineAlert>
      )}
      {goals.data && goals.data.goals.length === 0 && !showArchived && (
        <div className="border-t border-line-strong py-10 text-center">
          <p className="font-medium text-ink">No goals yet</p>
          <p className="mx-auto mt-1 max-w-sm text-ink-muted">
            An emergency fund, a trip, a laptop. Earmark money you already have and see how close
            you are, without moving it between accounts.
          </p>
          <Button variant="primary" className="mt-4" onPress={() => setCreating(true)}>
            <Plus aria-hidden className="size-4" strokeWidth={2} />
            Create a goal
          </Button>
        </div>
      )}
      {goals.data && (goals.data.goals.length > 0 || showArchived) && (
        <GoalOverview
          list={goals.data}
          showArchived={showArchived}
          onToggle={() => setShowArchived((v) => !v)}
        />
      )}
      <GoalFormDialog isOpen={creating} onOpenChange={setCreating} />
    </Page>
  );
}

function GoalOverview({
  list,
  showArchived,
  onToggle,
}: {
  list: GoalList;
  showArchived: boolean;
  onToggle: () => void;
}) {
  const active = list.goals.filter((g) => g.status !== 'archived');
  const archived = list.goals.filter((g) => g.status === 'archived');
  return (
    <div className="flex flex-col gap-8">
      <Earmarks earmarks={list.earmarks} remaining={list.remaining} />
      {active.length > 0 && (
        <ul className="border-t border-line-strong" aria-label="Goals">
          {active.map((g) => (
            <GoalRow key={g.id} goal={g} />
          ))}
        </ul>
      )}
      {showArchived && archived.length > 0 && (
        <section aria-labelledby="goals-archived">
          <h2 id="goals-archived" className="mb-1 text-xs font-medium text-ink-muted">
            Archived
          </h2>
          <ul className="border-t border-line-strong opacity-80">
            {archived.map((g) => (
              <GoalRow key={g.id} goal={g} />
            ))}
          </ul>
        </section>
      )}
      <div>
        <Button variant="ghost" size="sm" onPress={onToggle}>
          {showArchived ? 'Hide archived' : 'Show archived'}
        </Button>
      </div>
    </div>
  );
}

/** Earmarked money as a breakdown of what's held: never added on top. */
function Earmarks({ earmarks, remaining }: { earmarks: EarmarkSummary; remaining: string }) {
  const fmt = useFormat();
  const money = { currency: earmarks.currency, locale: fmt.locale };
  return (
    <section aria-label="Set aside">
      <dl className="grid border-y border-line-strong sm:grid-cols-3 sm:divide-x sm:divide-line">
        <Figure label="Set aside for goals">
          <MoneyText amount={earmarks.allocated} {...money} />
        </Figure>
        <Figure label="Still to save">
          <MoneyText amount={remaining} {...money} />
        </Figure>
        <Figure label="Not set aside">
          <MoneyText
            amount={earmarks.free}
            {...money}
            tone={earmarks.overAllocated ? 'negative' : 'plain'}
          />
        </Figure>
      </dl>
      <p
        className={cn('mt-2 text-xs', earmarks.overAllocated ? 'text-negative' : 'text-ink-muted')}
      >
        {earmarks.overAllocated ? (
          <>
            You’ve set aside more than your accounts hold (
            <MoneyText amount={earmarks.available} {...money} tone="negative" />
            ). Take some out of a goal, or add the account that holds it.
          </>
        ) : (
          <>
            Part of the <MoneyText amount={earmarks.available} {...money} tone="muted" /> in your
            accounts. Setting money aside doesn’t move it or change your net worth.
          </>
        )}
      </p>
    </section>
  );
}

function Figure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-2.5 last:border-b-0 sm:flex-col sm:gap-1 sm:border-b-0 sm:px-4 sm:py-3 sm:first:pl-0">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="text-base font-semibold tracking-tight sm:text-lg">{children}</dd>
    </div>
  );
}

export function GoalRow({ goal, compact }: { goal: GoalDto; compact?: boolean }) {
  const fmt = useFormat();
  const money = { currency: goal.currency, locale: fmt.locale };
  return (
    <li className="border-b border-line">
      <Link
        to={`/app/goals/${goal.id}`}
        aria-label={`${goal.name} goal`}
        className={cn(
          'group -mx-2 block rounded-control px-2 outline-none transition-colors duration-150 hover:bg-sunken focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand',
          compact ? 'py-3' : 'py-3.5',
        )}
      >
        <span className="flex items-baseline justify-between gap-4">
          <span className="flex min-w-0 items-center gap-2 font-medium text-ink">
            <span className="truncate">{goal.name}</span>
            {goal.status === 'achieved' && <Tag tone="positive">Reached</Tag>}
            {goal.overdue && <Tag tone="warning">Date passed</Tag>}
          </span>
          <span className="flex shrink-0 items-center gap-2 text-[13px] text-ink-muted">
            <MoneyText amount={goal.allocated} {...money} className="text-ink" />
            <span className="max-sm:hidden">
              of <MoneyText amount={goal.targetAmount} {...money} tone="muted" />
            </span>
            {!compact && (
              <ChevronRight
                aria-hidden
                className="size-4 text-ink-subtle transition-transform group-hover:translate-x-0.5"
              />
            )}
          </span>
        </span>
        <span aria-hidden className="mt-2 block h-1.5 bg-sunken">
          <span
            className={cn('block h-full', goal.status === 'achieved' ? 'bg-positive' : 'bg-brand')}
            style={{ width: `${goal.progress * 100}%` }}
          />
        </span>
        <span className="mt-1.5 flex flex-wrap justify-between gap-x-4 text-xs text-ink-muted">
          <span>
            {Math.round(goal.progress * 100)}%
            <span className="sm:hidden">
              {' '}
              of <MoneyText amount={goal.targetAmount} {...money} tone="muted" />
            </span>
            {goal.targetDate && <> · by {formatDate(goal.targetDate, fmt.dateLocale)}</>}
          </span>
          {goal.monthlyNeeded && (
            <span>
              <MoneyText amount={goal.monthlyNeeded} {...money} tone="muted" /> a month to make it
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}
