import type { CurrencyCode } from '@monvora/shared';
import { cn } from '@/lib/cn';
import { MoneyText } from './money-text';

/**
 * The period as a statement: money in, money out, a rule, and what is left.
 * Amounts are pre-computed decimal strings from the API (transfers excluded),
 * so every figure gets the full line and is never truncated.
 */
export function CashFlowSummary({
  income,
  expenses,
  net,
  currency,
  locale,
  className,
}: {
  income: string;
  expenses: string;
  net: string;
  currency: CurrencyCode;
  locale?: string;
  className?: string;
}) {
  const inflow = Number(income);
  const outflow = Number(expenses);
  const overspent = outflow > inflow;
  // Geometry only. Spent share of income, capped; overspend gets its own segment.
  const spentShare = inflow > 0 ? Math.min(outflow / inflow, 1) : outflow > 0 ? 1 : 0;
  const overShare = overspent && outflow > 0 ? (outflow - inflow) / outflow : 0;

  return (
    <div className={className}>
      <dl>
        <div className="flex items-baseline justify-between gap-4 py-1">
          <dt className="text-ink-muted">Money in</dt>
          <dd className="text-base font-medium">
            <MoneyText
              amount={income}
              currency={currency}
              locale={locale}
              sign="always"
              tone="positive"
            />
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-1">
          <dt className="text-ink-muted">Money out</dt>
          <dd className="text-base font-medium">
            <MoneyText amount={`-${expenses}`} currency={currency} locale={locale} />
          </dd>
        </div>
        <div className="mt-1 flex items-baseline justify-between gap-4 border-t border-line-strong pt-2">
          <dt className={cn('font-medium', overspent ? 'text-negative' : 'text-ink')}>
            {overspent ? 'Overspent' : 'Left over'}
          </dt>
          <dd className="text-2xl font-semibold tracking-tight sm:text-3xl">
            <MoneyText
              amount={net}
              currency={currency}
              locale={locale}
              tone={overspent ? 'negative' : 'plain'}
            />
          </dd>
        </div>
      </dl>

      <div className="mt-3 flex h-2 w-full bg-sunken" aria-hidden>
        {overspent ? (
          <>
            <div className="h-full bg-ink-subtle" style={{ width: `${(1 - overShare) * 100}%` }} />
            <div className="h-full bg-negative" style={{ width: `${overShare * 100}%` }} />
          </>
        ) : (
          <>
            <div className="h-full bg-ink-subtle" style={{ width: `${spentShare * 100}%` }} />
            <div className="h-full bg-brand" style={{ width: `${(1 - spentShare) * 100}%` }} />
          </>
        )}
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-ink-muted" aria-hidden>
        <span>Spent</span>
        <span className={cn(overspent && 'text-negative')}>
          {overspent ? 'More went out than came in' : 'Kept'}
        </span>
      </div>
    </div>
  );
}
