import { Meter } from 'react-aria-components';
import type { BudgetPeriodState, CurrencyCode } from '@monvora/shared';
import { cn } from '@/lib/cn';
import { CardLink } from '@/components/ui/card-link';
import { Tag } from '@/components/ui/feedback';
import { MoneyText } from './money-text';

export type BudgetStatus = 'on_track' | 'spending_fast' | 'near_limit' | 'over';

const statusView: Record<
  BudgetStatus,
  { label: string; tone: 'neutral' | 'warning' | 'negative'; fill: string }
> = {
  on_track: { label: 'On track', tone: 'neutral', fill: 'bg-brand' },
  spending_fast: { label: 'Spending fast', tone: 'warning', fill: 'bg-brand' },
  near_limit: { label: 'Near limit', tone: 'warning', fill: 'bg-warning-mark' },
  over: { label: 'Over budget', tone: 'negative', fill: 'bg-negative' },
};

/** Finished periods have a result, not a pace. */
function tagFor(status: BudgetStatus, state: BudgetPeriodState) {
  if (state === 'past') {
    return status === 'over'
      ? statusView.over
      : { label: 'Within budget', tone: 'neutral' as const, fill: statusView[status].fill };
  }
  if (state === 'upcoming')
    return { label: 'Not started', tone: 'neutral' as const, fill: 'bg-brand' };
  return statusView[status];
}

function timeLeft(state: BudgetPeriodState, daysLeft: number) {
  if (state === 'past') return 'ended';
  if (state === 'upcoming') return 'starts later';
  return daysLeft === 1 ? 'last day' : `${daysLeft} days to go`;
}

/**
 * One budget line with a pace marker: where spending would be today if it
 * were spread evenly over the period. Money values arrive pre-computed from
 * the API as decimal strings; floats here only position pixels.
 */
export function BudgetMeter({
  name,
  subtitle,
  spent,
  limit,
  remaining,
  currency,
  locale,
  elapsed,
  daysLeft,
  status,
  state = 'current',
  href,
  className,
}: {
  name: string;
  /** Makes the name the link that opens this budget (see CardLink). */
  href?: string;
  /** Under the name, e.g. the period or categories. */
  subtitle?: React.ReactNode;
  spent: string;
  limit: string;
  /** limit − spent, negative when over. */
  remaining: string;
  currency: CurrencyCode;
  locale?: string;
  /** Share of the period that has passed, 0–1. */
  elapsed: number;
  /** Including today. */
  daysLeft: number;
  status: BudgetStatus;
  state?: BudgetPeriodState;
  className?: string;
}) {
  const used = Number(spent) / Number(limit);
  const fill = Math.min(used, 1) * 100;
  const view = tagFor(status, state);
  const over = remaining.startsWith('-');
  const money = { currency, locale };

  return (
    <div className={cn('block', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0">
          {href ? (
            <CardLink to={href} className="block truncate font-medium text-ink">
              {name}
            </CardLink>
          ) : (
            <span className="block truncate font-medium text-ink">{name}</span>
          )}
          {subtitle && <span className="block truncate text-xs text-ink-muted">{subtitle}</span>}
        </span>
        <span className="flex shrink-0 items-center gap-2 text-[13px] text-ink-muted">
          <MoneyText amount={spent} {...money} className="text-ink" />
          <span className="max-sm:hidden">
            of <MoneyText amount={limit} {...money} tone="muted" />
          </span>
        </span>
      </div>

      {/* Only the bar is the meter: a meter's contents are presentational. */}
      <Meter
        value={Math.min(used * 100, 100)}
        aria-label={`${name} budget`}
        valueLabel={
          state === 'current'
            ? `${Math.round(used * 100)}% used, ${Math.round(elapsed * 100)}% of the period passed`
            : `${Math.round(used * 100)}% used`
        }
        className="relative mt-2 block h-1.5 bg-sunken"
      >
        <div
          className={cn('mark-grow h-full transition-[width] duration-300', view.fill)}
          style={{ width: `${fill}%` }}
        />
        {state === 'current' && (
          <div
            aria-hidden
            className="absolute -top-1 h-3.5 w-0.5 -translate-x-1/2 bg-ink"
            style={{ left: `${elapsed * 100}%` }}
          />
        )}
      </Meter>

      <div className="mt-2 flex items-center justify-between gap-3 text-xs text-ink-muted">
        <span>
          {/* Phones hide the "of limit" figure above, so the limit joins this line. */}
          {over ? (
            <>
              <MoneyText amount={remaining.slice(1)} {...money} tone="negative" /> over
              <span className="sm:hidden">
                {' '}
                the <MoneyText amount={limit} {...money} tone="muted" /> limit
              </span>
            </>
          ) : (
            <>
              <MoneyText amount={remaining} {...money} tone="muted" /> left
              <span className="sm:hidden">
                {' '}
                of <MoneyText amount={limit} {...money} tone="muted" />
              </span>
            </>
          )}
          {' · '}
          {timeLeft(state, daysLeft)}
        </span>
        <Tag tone={view.tone}>{view.label}</Tag>
      </div>
    </div>
  );
}
