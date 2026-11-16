import type { CurrencyCode, InsightDto } from '@monvora/shared';
import { BudgetMeter } from '@/components/money/budget-meter';
import { CashFlowSummary } from '@/components/money/cash-flow';
import { LedgerDay, LedgerRow, type LedgerItem } from '@/components/money/ledger';
import { Tag } from '@/components/ui/feedback';
import { describeInsight } from '@/features/insights/describe';
import { cn } from '@/lib/cn';
import { dateLocaleFor } from '@/lib/dates';

/*
 * Product views for the landing page, drawn with the app's own components and
 * made-up figures. Every one is labelled "Example figures" so it can't be read
 * as a claim about anyone's money. Amounts are decimal strings, as from the API.
 */

const IDR: CurrencyCode = 'IDR';
const LOCALE = 'en-ID';
const DATE_LOCALE = dateLocaleFor(LOCALE);

/** A frame for one example: a caption bar with the label, then the view. */
function ExampleFrame({
  title,
  className,
  children,
}: {
  title: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <figure className={cn('rounded-overlay border border-line bg-surface', className)}>
      <figcaption className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5 sm:px-5">
        <span className="text-[13px] font-medium text-ink">{title}</span>
        <Tag>Example figures</Tag>
      </figcaption>
      {children}
    </figure>
  );
}

/** Example figures, exported so a test can check they add up. */
export const MONTH = {
  income: '18500000',
  expenses: '11240000',
  net: '7260000',
  budgets: [
    {
      name: 'Groceries',
      spent: '1650000',
      limit: '3000000',
      remaining: '1350000',
      status: 'on_track',
    },
    {
      name: 'Eating out',
      spent: '1380000',
      limit: '1500000',
      remaining: '120000',
      status: 'near_limit',
    },
  ],
} as const;

/** The month as the Overview shows it: cash flow and two budgets at different paces. */
export function MonthExample({ className }: { className?: string }) {
  // Day 18 of a 30-day month: 60% of the period gone, 13 days left counting today.
  const pace = { elapsed: 0.6, daysLeft: 13, currency: IDR, locale: LOCALE };
  return (
    <ExampleFrame title="This month" className={className}>
      <div className="px-4 py-5 sm:px-5">
        <CashFlowSummary
          income={MONTH.income}
          expenses={MONTH.expenses}
          net={MONTH.net}
          currency={IDR}
          locale={LOCALE}
        />
      </div>
      <div className="space-y-5 border-t border-line px-4 py-5 sm:px-5">
        {MONTH.budgets.map((b) => (
          <BudgetMeter key={b.name} subtitle="Monthly" {...b} {...pace} />
        ))}
      </div>
    </ExampleFrame>
  );
}

export const LEDGER: LedgerItem[] = [
  {
    id: 'lunch',
    type: 'expense',
    description: 'Lunch with the team',
    category: 'Eating out',
    account: 'E-wallet',
    amount: '85000',
    currency: IDR,
  },
  {
    id: 'top-up',
    type: 'transfer',
    description: 'E-wallet top-up',
    account: 'Main bank',
    counterAccount: 'E-wallet',
    amount: '500000',
    currency: IDR,
  },
  {
    id: 'storage',
    type: 'expense',
    description: 'Cloud storage',
    category: 'Subscriptions',
    account: 'Credit card',
    amount: '2.99',
    currency: 'USD',
    // 2.99 × 16,280 (the example rate).
    baseAmount: '48677.2',
    baseCurrency: IDR,
  },
];

/** The day's net in rupiah, transfers excluded. */
export const LEDGER_NET = '-133677.2';

/** A day of the ledger: an expense, a transfer (no sign, not spending) and a dollar charge. */
export function LedgerExample({ className }: { className?: string }) {
  return (
    <ExampleFrame title="Transactions" className={className}>
      <ul className="px-4 pb-1.5 pt-4 sm:px-5">
        <LedgerDay label="Today" net={LEDGER_NET} currency={IDR} locale={LOCALE}>
          {LEDGER.map((item) => (
            <LedgerRow key={item.id} item={item} locale={LOCALE} />
          ))}
        </LedgerDay>
      </ul>
    </ExampleFrame>
  );
}

/** "YYYY-MM" for the month `back` months before the one containing `today`. */
export function monthBefore(today: Date, back: number): string {
  const d = new Date(Date.UTC(today.getFullYear(), today.getMonth() - back, 1));
  return d.toISOString().slice(0, 7);
}

function lastDayOf(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/**
 * A spending-change insight for last month, worded by the same function the
 * Insights page uses, so the example can't drift from the product.
 */
export function exampleInsight(today: Date): InsightDto {
  const month = monthBefore(today, 1);
  const history = [
    { month: monthBefore(today, 4), amount: '10850000' },
    { month: monthBefore(today, 3), amount: '11420000' },
    { month: monthBefore(today, 2), amount: '10730000' },
  ];
  return {
    id: 'example',
    rule: 'spending_change',
    tone: 'attention',
    href: '/app/transactions',
    month,
    amount: '12980000',
    average: '11000000',
    change: { amount: '1980000', percent: 0.18 },
    history,
    basis: { from: `${history[0]!.month}-01`, to: lastDayOf(month), transactionCount: 212 },
  };
}

/** An insight with its working shown, as on the Insights page. */
export function InsightExample({ className }: { className?: string }) {
  const text = describeInsight(exampleInsight(new Date()), IDR, LOCALE, DATE_LOCALE);
  return (
    <ExampleFrame title="Insights" className={className}>
      <div className="px-4 py-4 sm:px-5">
        <p className="font-medium text-ink">{text.title}</p>
        <p className="mt-0.5 text-[13px] text-ink-muted">{text.detail}</p>
        <p className="mt-4 text-[13px] font-medium text-ink">How this was worked out</p>
        <dl className="mt-2 border-t border-line text-[13px]">
          {text.evidence.map((e) => (
            <div key={e.label} className="flex justify-between gap-4 border-b border-line py-1.5">
              <dt className="text-ink-muted">{e.label}</dt>
              <dd className="figures text-right text-ink">{e.value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-xs text-ink-muted">{text.rule}</p>
      </div>
    </ExampleFrame>
  );
}
