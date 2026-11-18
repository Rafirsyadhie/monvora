import { useState } from 'react';
import { ArrowLeft, Pause, Pencil, Play, RotateCw, Square, Trash2 } from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import type { RecurringDetail } from '@monvora/shared';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { InlineAlert, Skeleton, Tag } from '@/components/ui/feedback';
import { useToast } from '@/components/ui/toast';
import { ApiError } from '@/lib/api';
import { formatDate } from '@/lib/dates';
import { useFormat } from '../me/api';
import { useDeleteRecurring, useRecurring, useRecurringAction } from './api';
import { OccurrenceActions, OccurrenceStatusTag, SignedAmount } from './occurrence-actions';
import { RecurringFormDialog } from './recurring-form';
import { ruleLabel } from './recurring-page';
import { scheduleText } from './schedule-text';
import { useDocumentTitle } from '@/lib/document-title';

export function RecurringDetailPage() {
  const { id = '' } = useParams();
  const rule = useRecurring(id);
  useDocumentTitle(rule.data ? ruleLabel(rule.data) : 'Recurring');
  return (
    <main className="mx-auto w-full max-w-4xl animate-page-in px-4 pb-28 pt-6 sm:px-6 lg:pb-16 lg:pt-10">
      <TextLink href="/app/recurring" className="inline-flex items-center gap-1.5 text-[13px]">
        <ArrowLeft aria-hidden className="size-3.5" strokeWidth={2} />
        Recurring
      </TextLink>
      {rule.isPending && (
        <div
          className="mt-6 flex flex-col gap-3"
          aria-busy="true"
          aria-label="Loading recurring transaction"
        >
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-4 w-72" />
        </div>
      )}
      {rule.isError &&
        (rule.error instanceof ApiError && rule.error.status === 404 ? (
          <div className="mt-6">
            <h1 tabIndex={-1} className="display text-[28px] leading-[1.15] text-ink outline-none">
              Recurring transaction not found
            </h1>
            <p className="mt-1 text-ink-muted">It may have been deleted.</p>
            <ButtonLink href="/app/recurring" variant="secondary" className="mt-4">
              Back to recurring
            </ButtonLink>
          </div>
        ) : (
          <InlineAlert
            tone="danger"
            title="Couldn’t load this recurring transaction"
            className="mt-6"
            action={
              <Button size="sm" variant="secondary" onPress={() => void rule.refetch()}>
                <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
                Retry
              </Button>
            }
          >
            {rule.error.message}
          </InlineAlert>
        ))}
      {rule.data && <Detail rule={rule.data} />}
    </main>
  );
}

function Detail({ rule }: { rule: RecurringDetail }) {
  const fmt = useFormat();
  const toast = useToast();
  const navigate = useNavigate();
  const action = useRecurringAction();
  const remove = useDeleteRecurring();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const label = ruleLabel(rule);

  async function run(kind: 'pause' | 'resume' | 'end', message: string) {
    try {
      await action.mutateAsync({ id: rule.id, version: rule.version, action: kind });
      toast({ message });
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
            className="display flex flex-wrap items-center gap-3 text-[28px] leading-[1.15] text-ink outline-none sm:text-[34px]"
          >
            {label}
            {rule.status !== 'active' && <Tag>{rule.status === 'paused' ? 'Paused' : 'Ended'}</Tag>}
            {rule.confirmFirst && <Tag>Confirm first</Tag>}
          </h1>
          <p className="mt-1 text-ink-muted">
            {scheduleText(rule, fmt.dateLocale)}
            {rule.endDate && <> until {formatDate(rule.endDate, fmt.dateLocale)}</>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onPress={() => setEditing(true)}>
            <Pencil aria-hidden className="size-3.5" strokeWidth={2} />
            Edit
          </Button>
          {rule.status === 'active' && (
            <Button
              variant="secondary"
              size="sm"
              isPending={action.isPending}
              onPress={() => void run('pause', `${label} paused.`)}
            >
              <Pause aria-hidden className="size-3.5" strokeWidth={2} />
              Pause
            </Button>
          )}
          {rule.status === 'paused' && (
            <Button
              variant="secondary"
              size="sm"
              isPending={action.isPending}
              onPress={() => void run('resume', `${label} resumed.`)}
            >
              <Play aria-hidden className="size-3.5" strokeWidth={2} />
              Resume
            </Button>
          )}
          {rule.status !== 'ended' && (
            <Button
              variant="secondary"
              size="sm"
              isPending={action.isPending}
              onPress={() => void run('end', `${label} ended.`)}
            >
              <Square aria-hidden className="size-3.5" strokeWidth={2} />
              End
            </Button>
          )}
          <Button variant="secondary" size="sm" onPress={() => setConfirmDelete(true)}>
            <Trash2 aria-hidden className="size-3.5" strokeWidth={2} />
            Delete
          </Button>
        </div>
      </div>

      <dl className="mt-8 max-w-md">
        <div className="flex items-baseline justify-between gap-4 border-b border-line-strong pb-3">
          <dt className="font-medium text-ink">Each time</dt>
          <dd className="display text-[clamp(24px,8vw,30px)] leading-tight">
            <SignedAmount amount={rule.amount} currency={rule.currency} type={rule.type} />
          </dd>
        </div>
        <Row label={rule.type === 'transfer' ? 'From' : 'Account'}>{rule.account.name}</Row>
        {rule.counterAccount && <Row label="To">{rule.counterAccount.name}</Row>}
        {rule.category && (
          <Row label="Category">
            {rule.category.parentName ? `${rule.category.parentName} › ` : ''}
            {rule.category.name}
            {rule.category.archived && ' (archived)'}
          </Row>
        )}
        <Row label="Next">
          {rule.status === 'active' && rule.nextDate
            ? formatDate(rule.nextDate, fmt.dateLocale, 'long')
            : rule.status === 'paused'
              ? 'Paused: resume to continue from today'
              : 'Ended'}
        </Row>
      </dl>

      {rule.upcoming.length > 0 && (
        <section aria-labelledby="recurring-upcoming" className="mt-10 max-w-md">
          <h2 id="recurring-upcoming" className="mb-2 display text-[20px] leading-tight text-ink">
            Coming up
          </h2>
          <ul className="border-t border-line-strong">
            {rule.upcoming.map((date) => (
              <li key={date} className="border-b border-line py-2 text-ink">
                {formatDate(date, fmt.dateLocale, 'long')}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="recurring-history" className="mt-10">
        <h2 id="recurring-history" className="mb-2 display text-[20px] leading-tight text-ink">
          History
        </h2>
        {rule.occurrences.length === 0 ? (
          <p className="border-t border-line-strong py-5 text-ink-muted">
            Nothing recorded yet. The first date is{' '}
            {rule.nextDate ? formatDate(rule.nextDate, fmt.dateLocale, 'long') : 'not scheduled'}.
          </p>
        ) : (
          <ul className="border-t border-line-strong">
            {rule.occurrences.map((o) => (
              <li
                key={o.id}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-2.5"
              >
                <span className="min-w-0">
                  <span className="block text-ink">
                    {formatDate(o.date, fmt.dateLocale, 'long')}
                  </span>
                  {o.reason && <span className="block text-xs text-negative">{o.reason}</span>}
                  {o.status === 'posted' && !o.transactionId && (
                    <span className="block text-xs text-ink-muted">
                      The transaction was deleted later.
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-3">
                  <OccurrenceStatusTag status={o.status} />
                  {(o.status === 'pending' || o.status === 'failed') && (
                    <OccurrenceActions occurrence={o} />
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <RecurringFormDialog isOpen={editing} onOpenChange={setEditing} rule={rule} />
      <ConfirmDialog
        isOpen={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${label}?`}
        confirmLabel="Delete schedule"
        isPending={remove.isPending}
        onConfirm={async () => {
          try {
            await remove.mutateAsync(rule.id);
            toast({ message: `${label} deleted.` });
            navigate('/app/recurring', { replace: true });
          } catch (error) {
            setConfirmDelete(false);
            toast({ tone: 'danger', message: (error as Error).message });
          }
        }}
      >
        The schedule and its history go. Transactions it already recorded stay in your ledger. To
        stop it but keep the history, end it instead.
      </ConfirmDialog>
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-2.5">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="text-right font-medium text-ink">{children}</dd>
    </div>
  );
}
