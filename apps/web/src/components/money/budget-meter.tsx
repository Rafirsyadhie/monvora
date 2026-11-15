import { Meter } from 'react-aria-components';
import type { CurrencyCode } from '@monvora/shared';
import { cn } from '@/lib/cn';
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

/**
 * One budget line with a pace marker: where spending would be today if it
 * were spread evenly over the period. Money values arrive pre-computed from
 * the API as decimal strings; floats here only position pixels.
 */
export function BudgetMeter({
  name,
  spent,
  limit,
  remaining,
  currency,
  elapsed,
  daysLeft,
  status,
  className,
}: {
  name: string;
  spent: string;
  limit: string;
  /** limit − spent, negative when over. */
  remaining: string;
  currency: CurrencyCode;
  /** Share of the period that has passed, 0–1. */
  elapsed: number;
  daysLeft: number;
  status: BudgetStatus;
  className?: string;
}) {
  const used = Number(spent) / Number(limit);
  const fill = Math.min(used, 1) * 100;
  const view = statusView[status];
  const over = remaining.startsWith('-');

  return (
    <Meter
      value={Math.min(used * 100, 100)}
      aria-label={`${name} budget`}
      valueLabel={`${Math.round(used * 100)}% used, ${Math.round(elapsed * 100)}% of the period passed`}
      className={cn('block', className)}
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="truncate font-medium text-ink">{name}</span>
        <span className="flex shrink-0 items-center gap-2 text-[13px] text-ink-muted">
          <MoneyText amount={spent} currency={currency} className="text-ink" />
          <span className="max-sm:hidden">
            of <MoneyText amount={limit} currency={currency} tone="muted" />
          </span>
        </span>
      </div>

      <div className="relative mt-2 h-1.5 bg-sunken">
        <div className={cn('h-full', view.fill)} style={{ width: `${fill}%` }} />
        <div
          aria-hidden
          className="absolute -top-1 h-3.5 w-0.5 -translate-x-1/2 bg-ink"
          style={{ left: `${elapsed * 100}%` }}
        />
      </div>

      <div className="mt-2 flex items-center justify-between gap-3 text-xs text-ink-muted">
        <span>
          {over ? (
            <>
              <MoneyText amount={remaining.slice(1)} currency={currency} tone="negative" /> over
            </>
          ) : (
            <>
              <MoneyText amount={remaining} currency={currency} tone="muted" /> left · {daysLeft}{' '}
              days to go
            </>
          )}
        </span>
        <Tag tone={view.tone}>{view.label}</Tag>
      </div>
    </Meter>
  );
}
