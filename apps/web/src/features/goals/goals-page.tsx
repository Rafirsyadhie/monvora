import { useState } from 'react';
import { Plus, RotateCw } from 'lucide-react';
import type { EarmarkSummary, GoalList } from '@monvora/shared';
import { MoneyText } from '@/components/money/money-text';
import { Button } from '@/components/ui/button';
import { InlineAlert, Skeleton } from '@/components/ui/feedback';
import { cn } from '@/lib/cn';
import { useFormat } from '../me/api';
import { Page } from '../shell/app-shell';
import { useGoals } from './api';
import { GoalRow } from './goal-row';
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
