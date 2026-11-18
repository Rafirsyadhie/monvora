import { useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Minus,
  Pencil,
  Plus,
  RotateCw,
  Trash2,
  Undo2,
} from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import type { GoalDetail } from '@monvora/shared';
import { ProgressRing } from '@/components/charts/progress-ring';
import { MoneyText } from '@/components/money/money-text';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { InlineAlert, Skeleton, Tag } from '@/components/ui/feedback';
import { useToast } from '@/components/ui/toast';
import { ApiError } from '@/lib/api';
import { formatDate } from '@/lib/dates';
import { signOf } from '@/lib/money';
import { useFormat } from '../me/api';
import { useDeleteContribution, useDeleteGoal, useGoal, useGoalArchived } from './api';
import { ContributionDialog, GoalFormDialog } from './goal-forms';
import { useDocumentTitle } from '@/lib/document-title';

export function GoalDetailPage() {
  const { id = '' } = useParams();
  const goal = useGoal(id);
  useDocumentTitle(goal.data?.name ?? 'Goal');
  return (
    <main className="mx-auto w-full max-w-4xl animate-page-in px-4 pb-28 pt-6 sm:px-6 lg:pb-16 lg:pt-10">
      <TextLink href="/app/goals" className="inline-flex items-center gap-1.5 text-[13px]">
        <ArrowLeft aria-hidden className="size-3.5" strokeWidth={2} />
        Goals
      </TextLink>
      {goal.isPending && (
        <div className="mt-6 flex flex-col gap-3" aria-busy="true" aria-label="Loading goal">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-10 w-full" />
        </div>
      )}
      {goal.isError &&
        (goal.error instanceof ApiError && goal.error.status === 404 ? (
          <div className="mt-6">
            <h1 tabIndex={-1} className="display text-[28px] leading-[1.15] text-ink outline-none">
              Goal not found
            </h1>
            <ButtonLink href="/app/goals" variant="secondary" className="mt-4">
              Back to goals
            </ButtonLink>
          </div>
        ) : (
          <InlineAlert
            tone="danger"
            title="Couldn’t load this goal"
            className="mt-6"
            action={
              <Button size="sm" variant="secondary" onPress={() => void goal.refetch()}>
                <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
                Retry
              </Button>
            }
          >
            {goal.error.message}
          </InlineAlert>
        ))}
      {goal.data && <Detail goal={goal.data} />}
    </main>
  );
}

function Detail({ goal }: { goal: GoalDetail }) {
  const fmt = useFormat();
  const toast = useToast();
  const navigate = useNavigate();
  const archive = useGoalArchived();
  const remove = useDeleteGoal();
  const undo = useDeleteContribution();
  const [editing, setEditing] = useState(false);
  const [moving, setMoving] = useState<'add' | 'withdraw' | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const money = { currency: goal.currency, locale: fmt.locale };
  const archived = goal.status === 'archived';

  async function toggleArchive() {
    try {
      await archive.mutateAsync({ id: goal.id, version: goal.version, archived: !archived });
      toast({ message: archived ? `${goal.name} restored.` : `${goal.name} archived.` });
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
            {goal.name}
            {goal.status === 'achieved' && <Tag tone="positive">Reached</Tag>}
            {archived && <Tag>Archived</Tag>}
          </h1>
          <p className="mt-1 text-ink-muted">
            {goal.targetDate
              ? `Target date ${formatDate(goal.targetDate, fmt.dateLocale, 'long')}`
              : 'No target date'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!archived && (
            <>
              <Button variant="primary" size="sm" onPress={() => setMoving('add')}>
                <Plus aria-hidden className="size-3.5" strokeWidth={2} />
                Set aside
              </Button>
              <Button
                variant="secondary"
                size="sm"
                isDisabled={signOf(goal.allocated) <= 0}
                onPress={() => setMoving('withdraw')}
              >
                <Minus aria-hidden className="size-3.5" strokeWidth={2} />
                Take out
              </Button>
            </>
          )}
          <Button variant="secondary" size="sm" onPress={() => setEditing(true)}>
            <Pencil aria-hidden className="size-3.5" strokeWidth={2} />
            Edit
          </Button>
          <Button
            variant="secondary"
            size="sm"
            isPending={archive.isPending}
            onPress={() => void toggleArchive()}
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

      <section aria-label="Progress" className="mt-8 max-w-xl">
        <div className="flex items-center gap-5 sm:gap-6">
          <ProgressRing
            progress={goal.progress}
            size={104}
            tone={goal.status === 'achieved' ? 'positive' : goal.overdue ? 'warning' : 'brand'}
          />
          <div className="min-w-0">
            <span className="block text-[13px] text-ink-muted">Set aside</span>
            <span className="display block text-[clamp(24px,7.5vw,40px)] leading-tight">
              <MoneyText amount={goal.allocated} {...money} />
            </span>
            <p className="mt-1 text-xs text-ink-muted">
              {Math.round(goal.progress * 100)}% of{' '}
              <MoneyText amount={goal.targetAmount} {...money} tone="muted" />
              {goal.achievedAt && (
                <> · reached {formatDate(goal.achievedAt.slice(0, 10), fmt.dateLocale)}</>
              )}
            </p>
          </div>
        </div>
        <dl className="mt-6">
          <Row label="Target">
            <MoneyText amount={goal.targetAmount} {...money} />
          </Row>
          <Row label="Still to save">
            <MoneyText amount={goal.remaining} {...money} />
          </Row>
          {goal.monthlyNeeded && (
            <Row label="Each month">
              <MoneyText amount={goal.monthlyNeeded} {...money} />
              <span className="block text-xs font-normal text-ink-muted">
                for {goal.monthsLeft} {goal.monthsLeft === 1 ? 'month' : 'months'} to make the date
              </span>
            </Row>
          )}
        </dl>
        {goal.overdue && (
          <InlineAlert tone="warning" title="The target date has passed" className="mt-4">
            Set a new date to see how much to set aside each month.
          </InlineAlert>
        )}
        <p className="mt-3 text-xs text-ink-muted">
          Setting money aside earmarks part of what’s in your accounts. It doesn’t move money or
          change your balances or net worth.
        </p>
      </section>

      <section aria-labelledby="goal-history" className="mt-10">
        <h2 id="goal-history" className="mb-2 display text-[20px] leading-tight text-ink">
          History
        </h2>
        {goal.contributions.length === 0 ? (
          <p className="border-t border-line-strong py-5 text-ink-muted">Nothing set aside yet.</p>
        ) : (
          <ul className="border-t border-line-strong" aria-label="Contributions">
            {goal.contributions.map((c) => (
              <li
                key={c.id}
                className="flex items-center justify-between gap-3 border-b border-line py-2.5"
              >
                <span className="min-w-0">
                  <span className="block text-ink">
                    {formatDate(c.contributedOn, fmt.dateLocale, 'long')}
                  </span>
                  {c.note && (
                    <span className="block truncate text-xs text-ink-muted">{c.note}</span>
                  )}
                </span>
                <span className="flex items-center gap-2">
                  <MoneyText
                    amount={c.amount}
                    {...money}
                    sign="always"
                    tone={signOf(c.amount) > 0 ? 'plain' : 'muted'}
                    className="font-medium"
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Undo entry of ${formatDate(c.contributedOn, fmt.dateLocale)}`}
                    isPending={undo.isPending && undo.variables === c.id}
                    onPress={async () => {
                      try {
                        await undo.mutateAsync(c.id);
                        toast({ message: 'Entry removed.' });
                      } catch (error) {
                        toast({ tone: 'danger', message: (error as Error).message });
                      }
                    }}
                  >
                    <Undo2 aria-hidden className="size-4" strokeWidth={1.75} />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <GoalFormDialog isOpen={editing} onOpenChange={setEditing} goal={goal} />
      {moving && (
        <ContributionDialog
          goal={goal}
          isOpen
          onOpenChange={(open) => !open && setMoving(null)}
          initialKind={moving}
        />
      )}
      <ConfirmDialog
        isOpen={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${goal.name}?`}
        confirmLabel="Delete goal"
        isPending={remove.isPending}
        onConfirm={async () => {
          try {
            await remove.mutateAsync(goal.id);
            toast({ message: `${goal.name} deleted.` });
            navigate('/app/goals', { replace: true });
          } catch (error) {
            setConfirmDelete(false);
            toast({ tone: 'danger', message: (error as Error).message });
          }
        }}
      >
        Its history goes too. No money moves: what was set aside simply stops being earmarked.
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
