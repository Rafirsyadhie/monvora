import { ChevronRight } from 'lucide-react';
import type { GoalDto } from '@monvora/shared';
import { ProgressRing } from '@/components/charts/progress-ring';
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
  const tone = goal.status === 'achieved' ? 'positive' : goal.overdue ? 'warning' : 'brand';
  return (
    <li className="border-b border-line">
      <div className={cn(cardRowClass, 'flex items-center gap-4', compact ? 'py-3' : 'py-4')}>
        <ProgressRing progress={goal.progress} tone={tone} size={compact ? 44 : 56} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-4">
            <span className="flex min-w-0 items-center gap-2 font-medium text-ink">
              <CardLink to={`/app/goals/${goal.id}`} className="truncate">
                {goal.name}
              </CardLink>
              {goal.status === 'achieved' && <Tag tone="positive">Reached</Tag>}
              {goal.overdue && <Tag tone="warning">Date passed</Tag>}
            </span>
            {!compact && (
              <ChevronRight
                aria-hidden
                className="size-4 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5"
              />
            )}
          </span>
          <span className="mt-0.5 block text-[13px] text-ink-muted">
            <MoneyText amount={goal.allocated} {...money} className="text-ink" /> of{' '}
            <MoneyText amount={goal.targetAmount} {...money} tone="muted" />
            <span className="sr-only"> ({Math.round(goal.progress * 100)}%)</span>
          </span>
          {(goal.targetDate || goal.monthlyNeeded) && (
            <span className="mt-1 flex flex-wrap gap-x-3 text-xs text-ink-muted">
              {goal.targetDate && <span>By {formatDate(goal.targetDate, fmt.dateLocale)}</span>}
              {goal.monthlyNeeded && (
                <span>
                  <MoneyText amount={goal.monthlyNeeded} {...money} tone="muted" /> a month to make
                  it
                </span>
              )}
            </span>
          )}
        </span>
      </div>
    </li>
  );
}
