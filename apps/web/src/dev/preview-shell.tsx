import { useState } from 'react';
import {
  ArrowLeftRight,
  CalendarDays,
  ChartLine,
  CreditCard,
  Ellipsis,
  FileText,
  Flag,
  Gauge,
  Menu,
  Plus,
  Scale,
  Settings,
  Target,
  Wallet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/choice';
import { Select, SelectItem } from '@/components/ui/select';
import { Tag } from '@/components/ui/feedback';
import { BudgetMeter } from '@/components/money/budget-meter';
import { CashFlowSummary } from '@/components/money/cash-flow';
import { LedgerDay, LedgerRow } from '@/components/money/ledger';
import { cn } from '@/lib/cn';
import { sampleBudgets, sampleLedger, samplePeriod, sampleStatement } from './sample-data';

const NAV = [
  { group: null, items: [{ label: 'Overview', icon: Gauge, active: true }] },
  {
    group: 'Money',
    items: [
      { label: 'Transactions', icon: ArrowLeftRight },
      { label: 'Accounts', icon: Wallet },
    ],
  },
  {
    group: 'Plan',
    items: [
      { label: 'Budgets', icon: Target },
      { label: 'Goals', icon: Flag },
      { label: 'Debts', icon: CreditCard },
    ],
  },
  {
    group: 'Insight',
    items: [
      { label: 'Analytics', icon: ChartLine },
      { label: 'Net worth', icon: Scale },
      { label: 'Reports', icon: FileText },
      { label: 'Calendar', icon: CalendarDays },
    ],
  },
] as const;

const PERIODS = [
  { id: 'week', label: 'This week' },
  { id: 'month', label: 'This month' },
  { id: 'last-month', label: 'Last month' },
  { id: 'year', label: 'This year' },
  { id: 'custom', label: 'Custom' },
];

function Wordmark() {
  return (
    <span className="flex items-center gap-2 text-[15px] font-semibold tracking-tight text-ink">
      <span aria-hidden className="size-2.5 bg-brand" />
      Monvora
    </span>
  );
}

/** The direction applied to a real working layout (sample data, not wired to the API). */
export function PreviewShell() {
  const [period, setPeriod] = useState('month');

  return (
    <div className="overflow-hidden rounded-overlay border border-line bg-canvas">
      <div className="flex">
        <aside className="hidden w-56 shrink-0 flex-col border-r border-line px-3 py-4 lg:flex">
          <div className="px-2.5 pb-5">
            <Wordmark />
          </div>
          <nav aria-label="Main (preview)" className="flex flex-1 flex-col gap-4">
            {NAV.map((section) => (
              <div key={section.group ?? 'top'}>
                {section.group && (
                  <p className="px-2.5 pb-1 text-xs text-ink-subtle">{section.group}</p>
                )}
                <ul className="flex flex-col gap-px">
                  {section.items.map((item) => (
                    <li key={item.label}>
                      <a
                        href="#preview"
                        aria-current={'active' in item ? 'page' : undefined}
                        className={cn(
                          'flex h-8 items-center gap-2.5 rounded-control px-2.5 text-[13px] transition-colors duration-150',
                          'active' in item
                            ? 'bg-brand-soft font-medium text-brand'
                            : 'text-ink-muted hover:bg-sunken hover:text-ink',
                        )}
                      >
                        <item.icon aria-hidden className="size-4" strokeWidth={1.75} />
                        {item.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <a
              href="#preview"
              className="mt-auto flex h-8 items-center gap-2.5 rounded-control px-2.5 text-[13px] text-ink-muted hover:bg-sunken hover:text-ink"
            >
              <Settings aria-hidden className="size-4" strokeWidth={1.75} />
              Settings
            </a>
          </nav>
        </aside>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between border-b border-line px-4 py-3 lg:hidden">
            <Wordmark />
            <Button variant="ghost" size="sm" aria-label="Open menu">
              <Menu aria-hidden className="size-4" strokeWidth={1.75} />
            </Button>
          </div>

          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3">
              <h3 className="text-xl font-semibold tracking-tight text-ink">Overview</h3>
              <Tag>Sample data</Tag>
            </div>
            <div className="flex items-center gap-2">
              <div className="max-md:hidden">
                <SegmentedControl
                  label="Period"
                  options={PERIODS}
                  value={period}
                  onChange={setPeriod}
                />
              </div>
              <Select
                label="Period"
                hideLabel
                className="w-36 md:hidden"
                selectedKey={period}
                onSelectionChange={(key) => key != null && setPeriod(String(key))}
              >
                {PERIODS.map((p) => (
                  <SelectItem key={p.id} id={p.id}>
                    {p.label}
                  </SelectItem>
                ))}
              </Select>
              <Button variant="primary" size="sm" className="max-lg:hidden">
                <Plus aria-hidden className="size-4" strokeWidth={2} />
                New transaction
              </Button>
            </div>
          </header>

          <div className="grid xl:grid-cols-[minmax(0,1fr)_22rem]">
            <section className="px-4 py-5 sm:px-6" aria-label="Statement">
              <p className="text-xs text-ink-muted">{samplePeriod.label} · statement so far</p>
              <CashFlowSummary className="mt-3" currency="IDR" {...sampleStatement} />

              <div className="mt-8 flex items-baseline justify-between">
                <h4 className="text-[15px] font-semibold text-ink">Recent activity</h4>
                <a
                  href="#preview"
                  className="text-[13px] font-medium text-brand hover:underline underline-offset-4"
                >
                  View all
                </a>
              </div>
              <ul className="mt-2">
                {sampleLedger.map((day) => (
                  <LedgerDay key={day.label} label={day.label} net={day.net} currency="IDR">
                    {day.items.map((item) => (
                      <LedgerRow key={item.id} item={item} />
                    ))}
                  </LedgerDay>
                ))}
              </ul>
            </section>

            <section
              className="border-t border-line px-4 py-5 sm:px-6 xl:border-l xl:border-t-0"
              aria-label="Budgets"
            >
              <div className="flex items-baseline justify-between">
                <h4 className="text-[15px] font-semibold text-ink">Budgets</h4>
                <span className="text-xs text-ink-muted">{samplePeriod.daysLeft} days left</span>
              </div>
              <ul className="mt-4 flex flex-col gap-5">
                {sampleBudgets.map((b) => (
                  <li key={b.name}>
                    <BudgetMeter
                      {...b}
                      currency="IDR"
                      elapsed={samplePeriod.elapsed}
                      daysLeft={samplePeriod.daysLeft}
                    />
                  </li>
                ))}
              </ul>
              <p className="mt-5 text-xs text-ink-muted">
                The dark tick marks today: where spending would be if it were spread evenly across
                the month.
              </p>
            </section>
          </div>

          <nav
            aria-label="Main, mobile (preview)"
            className="grid grid-cols-5 border-t border-line bg-surface lg:hidden"
          >
            {[
              { label: 'Overview', icon: Gauge, active: true },
              { label: 'Activity', icon: ArrowLeftRight },
              { label: 'Add', icon: Plus, primary: true },
              { label: 'Budgets', icon: Target },
              { label: 'More', icon: Ellipsis },
            ].map((item) => (
              <a
                key={item.label}
                href="#preview"
                aria-current={item.active ? 'page' : undefined}
                className={cn(
                  'flex h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium',
                  item.active ? 'text-brand' : 'text-ink-muted',
                )}
              >
                {item.primary ? (
                  <span className="flex size-9 items-center justify-center rounded-control bg-brand text-brand-ink">
                    <item.icon aria-hidden className="size-5" strokeWidth={2} />
                    <span className="sr-only">{item.label} transaction</span>
                  </span>
                ) : (
                  <>
                    <item.icon aria-hidden className="size-5" strokeWidth={1.75} />
                    {item.label}
                  </>
                )}
              </a>
            ))}
          </nav>
        </div>
      </div>
    </div>
  );
}
