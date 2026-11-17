import { ChevronRight } from 'lucide-react';
import type { GoalDto } from '@monvora/shared';
import { MoneyText } from '@/components/money/money-text';
import { CardLink, cardRowClass } from '@/components/ui/card-link';
import { Tag } from '@/components/ui/feedback';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/dates';
import { useFormat } from '../me/api';

/*
 * One goal in a list. In its own module so the Overview can show goals
 * without downloading the goal forms.
 */
export function GoalRow({ goal, compact }: { goal: GoalDto; compact?: boolean }) {
  const fmt = useFormat();
  const money = { currency: goal.currency, locale: fmt.locale };
  return (
    <li className="border-b border-line">
      <div className={cn(cardRowClass, 'block', compact ? 'py-3' : 'py-3.5')}>
        <span className="flex items-baseline justify-between gap-4">
          <span className="flex min-w-0 items-center gap-2 font-medium text-ink">
            <CardLink to={`/app/goals/${goal.id}`} className="truncate">
              {goal.name}
            </CardLink>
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
      </div>
    </li>
  );
}
