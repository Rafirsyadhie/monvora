import { useState } from 'react';
import { ChevronRight, CircleSlash, Pause, Plus, RotateCw } from 'lucide-react';
import type { OccurrenceDto, RecurringRuleDto, RecurringStatus } from '@monvora/shared';
import { CardLink, cardRowClass } from '@/components/ui/card-link';
import { cn } from '@/lib/cn';
import { chipTone, DateChip } from '@/components/ui/date-chip';
import { Button } from '@/components/ui/button';
import { InlineAlert, Skeleton, Tag } from '@/components/ui/feedback';
import { formatDate } from '@/lib/dates';
import { useFormat } from '../me/api';
import { Page } from '../shell/app-shell';
import { useRecurringList } from './api';
import { OccurrenceActions, SignedAmount } from './occurrence-actions';
import { RecurringFormDialog } from './recurring-form';
import { scheduleText } from './schedule-text';

const GROUPS: { status: RecurringStatus; title: string }[] = [
  { status: 'active', title: 'Active' },
  { status: 'paused', title: 'Paused' },
  { status: 'ended', title: 'Ended' },
];

export function ruleLabel(rule: Pick<RecurringRuleDto, 'description' | 'category'>) {
  return rule.description || rule.category?.name || 'Transfer';
}

export function RecurringPage() {
  const list = useRecurringList();
  const [creating, setCreating] = useState(false);
  return (
    <Page
      title="Recurring"
      description="Transactions that repeat, recorded for you on schedule."
      actions={
        <Button variant="primary" onPress={() => setCreating(true)}>
          <Plus aria-hidden className="size-4" strokeWidth={2} />
          New recurring
        </Button>
      }
    >
      {list.isPending && (
        <div
          className="flex flex-col gap-3"
          aria-busy="true"
          aria-label="Loading recurring transactions"
        >
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      )}
      {list.isError && (
        <InlineAlert
          tone="danger"
          title="Couldn’t load recurring transactions"
          action={
            <Button
              size="sm"
              variant="secondary"
              onPress={() => void list.refetch()}
              isPending={list.isFetching}
            >
              <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
              Retry
            </Button>
          }
        >
          {list.error.message}
        </InlineAlert>
      )}
      {list.data && list.data.rules.length === 0 && (
        <div className="border-t border-line-strong py-10 text-center">
          <p className="font-medium text-ink">No recurring transactions yet</p>
          <p className="mx-auto mt-1 max-w-sm text-ink-muted">
            Salary, rent, subscriptions, savings transfers: set them up once and Monvora records
            each one on its date.
          </p>
          <Button variant="primary" className="mt-4" onPress={() => setCreating(true)}>
            <Plus aria-hidden className="size-4" strokeWidth={2} />
            Set one up
          </Button>
        </div>
      )}
      {list.data && list.data.rules.length > 0 && (
        <div className="flex flex-col gap-8">
          {list.data.pending.length > 0 && (
            <OccurrenceSection
              id="recurring-pending"
              title={`Waiting for you (${list.data.pending.length})`}
              note="These use “Confirm first”. Check the amount, then record or skip."
              occurrences={list.data.pending}
            />
          )}
          {list.data.failed.length > 0 && (
            <OccurrenceSection
              id="recurring-failed"
              title={`Couldn’t record (${list.data.failed.length})`}
              note="Fix the reason (for example, restore an archived account), then try again."
              occurrences={list.data.failed}
            />
          )}
          {GROUPS.map(({ status, title }) => {
            const rules = list.data.rules.filter((r) => r.status === status);
            if (rules.length === 0) return null;
            return (
              <section key={status} aria-labelledby={`recurring-${status}`}>
                <h2 id={`recurring-${status}`} className="mb-1 text-xs font-medium text-ink-muted">
                  {title}
                </h2>
                <ul className="border-t border-line-strong">
                  {rules.map((r) => (
                    <RuleRow key={r.id} rule={r} />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      <RecurringFormDialog isOpen={creating} onOpenChange={setCreating} />
    </Page>
  );
}

function OccurrenceSection({
  id,
  title,
  note,
  occurrences,
}: {
  id: string;
  title: string;
  note: string;
  occurrences: OccurrenceDto[];
}) {
  const fmt = useFormat();
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="display text-[20px] leading-tight text-ink">
        {title}
      </h2>
      <p className="mb-2 text-[13px] text-ink-muted">{note}</p>
      <ul className="border-t border-line-strong">
        {occurrences.map((o) => (
          <li
            key={o.id}
            className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3"
          >
            <div className="flex min-w-0 items-center gap-3">
              <DateChip date={o.date} locale={fmt.dateLocale} />
              <div className="min-w-0">
                <p className="truncate font-medium text-ink">{o.label}</p>
                <p className="text-xs text-ink-muted">
                  {formatDate(o.date, fmt.dateLocale, 'long')}
                  {o.reason && <span className="text-negative"> · {o.reason}</span>}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <SignedAmount
                amount={o.amount}
                currency={o.currency}
                type={o.type}
                className="font-medium"
              />
              <OccurrenceActions occurrence={o} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function RuleRow({ rule }: { rule: RecurringRuleDto }) {
  const fmt = useFormat();
  const label = ruleLabel(rule);
  return (
    <li className="border-b border-line">
      <div className={cn(cardRowClass, 'flex items-center justify-between gap-4 py-3')}>
        <span className="flex min-w-0 items-center gap-3">
          {rule.status === 'active' && rule.nextDate ? (
            <DateChip
              date={rule.nextDate}
              locale={fmt.dateLocale}
              tone={chipTone(fmt.today, rule.nextDate)}
            />
          ) : (
            <span
              aria-hidden
              className="flex h-[46px] w-11 shrink-0 items-center justify-center rounded-control border border-line bg-sunken text-ink-subtle"
            >
              {rule.status === 'paused' ? (
                <Pause className="size-4" strokeWidth={2} />
              ) : (
                <CircleSlash className="size-4" strokeWidth={2} />
              )}
            </span>
          )}
          <span className="min-w-0">
            <span className="flex items-center gap-2 truncate font-medium text-ink">
              <CardLink to={`/app/recurring/${rule.id}`} className="truncate">
                {label}
              </CardLink>
              {rule.confirmFirst && <Tag>Confirm first</Tag>}
              {rule.pendingCount > 0 && <Tag tone="brand">{rule.pendingCount} waiting</Tag>}
              {rule.failedCount > 0 && <Tag tone="negative">{rule.failedCount} failed</Tag>}
            </span>
            <span className="mt-0.5 block truncate text-xs text-ink-muted">
              {scheduleText(rule, fmt.dateLocale)} · {rule.account.name}
              {rule.counterAccount && <> → {rule.counterAccount.name}</>}
            </span>
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-3">
          <span className="flex flex-col items-end">
            <SignedAmount
              amount={rule.amount}
              currency={rule.currency}
              type={rule.type}
              className="font-medium"
            />
            <span className="text-xs text-ink-muted">
              {rule.status === 'active' && rule.nextDate
                ? `Next ${formatDate(rule.nextDate, fmt.dateLocale)}`
                : rule.status === 'paused'
                  ? 'Paused'
                  : 'Ended'}
            </span>
          </span>
          <ChevronRight
            aria-hidden
            className="size-4 text-ink-subtle transition-transform group-hover:translate-x-0.5"
          />
        </span>
      </div>
    </li>
  );
}
