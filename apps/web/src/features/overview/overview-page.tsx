import { Fragment, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  Check,
  Plus,
  RotateCw,
  Scale,
  SlidersHorizontal,
  Wallet,
} from 'lucide-react';
import { Link, useLocation, useSearchParams } from 'react-router';
import {
  OVERVIEW_PERIOD_LABELS,
  OVERVIEW_PERIODS,
  addDays,
  daysBetween,
  isoDateSchema,
  type DashboardLayout,
  type DashboardWidget,
  type OverviewDto,
  type OverviewPeriod,
} from '@monvora/shared';
import { AccountBalance } from '@/components/money/account-balance';
import { AccountKindIcon } from '@/components/money/account-kind-icon';
import { Panel, PanelHeader, panelClass, panelListClass } from '@/components/ui/panel';
import { BudgetMeter } from '@/components/money/budget-meter';
import { MoneyText } from '@/components/money/money-text';
import { Button, TextLink } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/choice';
import { DateField } from '@/components/ui/date-field';
import { InlineAlert, Skeleton, Tag } from '@/components/ui/feedback';
import { Select, SelectItem } from '@/components/ui/select';
import { CardLink, cardRowClass } from '@/components/ui/card-link';
import { PaceChart } from '@/components/charts/pace-chart';
import { Sparkline } from '@/components/charts/sparkline';
import { useWidth } from '@/components/charts/use-width';
import { cn } from '@/lib/cn';
import { chipTone, DateChip } from '@/components/ui/date-chip';
import { formatDate, formatRange } from '@/lib/dates';
import { formatMoney, signOf } from '@/lib/money';
import { categoryNames } from '../budgets/budget-labels';
import { useFormat, useProfile } from '../me/api';
import { Page } from '../shell/app-shell';
import { useTransactionDialog } from '../transactions/transaction-dialog-context';
import { GoalRow } from '../goals/goal-row';
import { InsightsSummary } from '../insights/insights-page';
import { useMediaQuery } from '@/lib/use-media-query';
import { CustomizeDialog } from './customize-dialog';
import { SignedAmount } from '@/components/money/signed-amount';
import { dayLabel, TransactionLedger } from '../transactions/transaction-ledger';
import { prefetchWhenSignedIn } from '@/lib/query-client';
import { insightsQuery } from '../insights/api';
import { overviewQuery, useOverview, type OverviewFilters } from './api';

const NOTICES: Record<string, string> = {
  'onboarding-complete': 'You’re all set. Your first account and default categories are ready.',
  'email-confirmed': 'Email confirmed. Welcome to Monvora.',
  'password-updated': 'Your password has been updated.',
};

const PERIOD_OPTIONS = OVERVIEW_PERIODS.map((p) => ({ id: p, label: OVERVIEW_PERIOD_LABELS[p] }));

const validDate = (value: string | null) =>
  value && isoDateSchema.safeParse(value).success ? value : '';

function readFilters(params: URLSearchParams): OverviewFilters & { valid: boolean } {
  const raw = params.get('period');
  const period = OVERVIEW_PERIODS.find((p) => p === raw) ?? 'month';
  if (period !== 'custom') return { period, valid: true };
  const from = validDate(params.get('from'));
  const to = validDate(params.get('to'));
  return { period, from, to, valid: Boolean(from && to && from <= to) };
}

/**
 * Starts the statement and insights requests as soon as this page's code
 * arrives, instead of after the app frame has rendered. Never blocks.
 */
export function loader({ request }: { request: Request }) {
  const { valid, ...filters } = readFilters(new URL(request.url).searchParams);
  if (valid) prefetchWhenSignedIn(overviewQuery(filters));
  prefetchWhenSignedIn(insightsQuery);
  return null;
}

/** The same view on the Transactions page. */
function transactionsHref(data: OverviewDto, extra: Record<string, string> = {}) {
  const params = new URLSearchParams(extra);
  if (data.period === 'custom') {
    params.set('period', 'custom');
    params.set('from', data.from);
    params.set('to', data.to);
  } else if (data.period !== 'month') {
    params.set('period', data.period);
  }
  const text = params.toString();
  return `/app/transactions${text ? `?${text}` : ''}`;
}

export function OverviewPage() {
  const { profile, preferences } = useProfile();
  const [customizing, setCustomizing] = useState(false);
  const fmt = useFormat();
  const location = useLocation();
  const notice = NOTICES[(location.state as { notice?: string } | null)?.notice ?? ''];
  const [params, setParams] = useSearchParams();
  const { valid, ...filters } = readFilters(params);
  const overview = useOverview(filters, { enabled: valid });

  const setPeriod = (period: OverviewPeriod) => {
    if (period === 'month') setParams({}, { replace: true });
    else if (period === 'custom') {
      const from = overview.data?.from ?? fmt.today;
      const to = overview.data?.to ?? fmt.today;
      setParams({ period, from, to }, { replace: true });
    } else setParams({ period }, { replace: true });
  };
  const setRange = (patch: { from?: string; to?: string }) =>
    setParams(
      {
        period: 'custom',
        from: patch.from ?? filters.from ?? '',
        to: patch.to ?? filters.to ?? '',
      },
      { replace: true },
    );

  return (
    <Page
      title={`Hello, ${profile.displayName ?? 'there'}`}
      description={formatDate(fmt.today, fmt.dateLocale, 'long')}
      wide
      actions={
        <>
          <SegmentedControl
            label="Period"
            options={PERIOD_OPTIONS}
            value={filters.period}
            onChange={(p) => setPeriod(p as OverviewPeriod)}
            className="max-md:hidden"
          />
          <Select
            label="Period"
            hideLabel
            selectedKey={filters.period}
            onSelectionChange={(key) => key && setPeriod(String(key) as OverviewPeriod)}
            className="w-40 md:hidden"
          >
            {PERIOD_OPTIONS.map((o) => (
              <SelectItem key={o.id} id={o.id}>
                {o.label}
              </SelectItem>
            ))}
          </Select>
          <Button variant="secondary" onPress={() => setCustomizing(true)}>
            <SlidersHorizontal aria-hidden className="size-4" strokeWidth={2} />
            Customize
          </Button>
        </>
      }
    >
      {notice && <InlineAlert tone="success" title={notice} className="mb-6" />}
      {filters.period === 'custom' && (
        <div className="mb-6 grid max-w-md gap-3 sm:grid-cols-2">
          <DateField
            label="From"
            value={filters.from ?? ''}
            onChange={(from) => setRange({ from })}
          />
          <DateField
            label="To"
            value={filters.to ?? ''}
            onChange={(to) => setRange({ to })}
            errorMessage={
              filters.from && filters.to && filters.to < filters.from
                ? 'The end date is before the start.'
                : undefined
            }
          />
        </div>
      )}
      {overview.isPending && valid && <OverviewSkeleton />}
      {overview.isError && (
        <InlineAlert
          tone="danger"
          title="Couldn’t load your overview"
          action={
            <Button
              size="sm"
              variant="secondary"
              onPress={() => void overview.refetch()}
              isPending={overview.isFetching}
            >
              <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
              Retry
            </Button>
          }
        >
          {overview.error.message}
        </InlineAlert>
      )}
      {overview.data && (
        <div
          className={cn(
            'transition-opacity duration-150',
            overview.isPlaceholderData && 'opacity-60',
          )}
          aria-busy={overview.isPlaceholderData}
        >
          <OverviewBody
            data={overview.data}
            layout={preferences.dashboard}
            onCustomize={() => setCustomizing(true)}
          />
        </div>
      )}
      <CustomizeDialog
        layout={preferences.dashboard}
        isOpen={customizing}
        onOpenChange={setCustomizing}
      />
    </Page>
  );
}

function OverviewSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading overview" className="flex flex-col gap-5">
      <Skeleton className="h-48 w-full rounded-[12px]" />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
        <Skeleton className="h-80 w-full rounded-[12px]" />
        <Skeleton className="h-80 w-full rounded-[12px]" />
      </div>
    </div>
  );
}

function OverviewBody({
  data,
  layout,
  onCustomize,
}: {
  data: OverviewDto;
  layout: DashboardLayout;
  onCustomize: () => void;
}) {
  if (!data.hasTransactions) {
    return (
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
        <GettingStarted data={data} />
        <AccountsSection data={data} />
      </div>
    );
  }
  return <Dashboard data={data} layout={layout} onCustomize={onCustomize} />;
}

const WIDGETS: Record<DashboardWidget, (data: OverviewDto) => React.ReactNode> = {
  cash_flow: (data) => <KeyFigures data={data} />,
  pace: (data) => <PaceSection data={data} />,
  insights: () => <InsightsSummary />,
  spending: (data) => <SpendingSection data={data} />,
  recent: (data) => <RecentSection data={data} />,
  budgets: (data) => <BudgetsSection data={data} />,
  upcoming: (data) => <UpcomingSection data={data} />,
  goals: (data) => <GoalsSection data={data} />,
  accounts: (data) => <AccountsSection data={data} />,
};

/**
 * Where each section sits on wide screens: the key figures across the top,
 * analysis (charts and lists) in the wide column, status in the narrow one.
 */
const COLUMN: Record<DashboardWidget, 'top' | 'main' | 'side'> = {
  cash_flow: 'top',
  pace: 'main',
  insights: 'main',
  spending: 'main',
  recent: 'main',
  budgets: 'side',
  upcoming: 'side',
  goals: 'side',
  accounts: 'side',
};

/**
 * The sections in the person's order, as cards. Wide screens show the key
 * figures first, then two columns that stack independently (each section in
 * its own column, in that order); narrow screens follow the order exactly.
 * Budget alerts always come first: they're warnings, not a section.
 */
function Dashboard({
  data,
  layout,
  onCustomize,
}: {
  data: OverviewDto;
  layout: DashboardLayout;
  onCustomize: () => void;
}) {
  const wide = useMediaQuery('(min-width: 1024px)');
  const visible = layout.order.filter((w) => !layout.hidden.includes(w));
  const column = (c: 'top' | 'main' | 'side') => visible.filter((w) => COLUMN[w] === c);
  const render = (list: DashboardWidget[]) =>
    list.map((w) => <Fragment key={w}>{WIDGETS[w](data)}</Fragment>);
  return (
    <div className="flex flex-col gap-5">
      <BudgetAlerts data={data} />
      {visible.length === 0 ? (
        <div className={cn(panelClass, 'px-6 py-10 text-center')}>
          <p className="font-medium text-ink">Every section is hidden</p>
          <Button variant="secondary" className="mt-3" onPress={onCustomize}>
            Customize the overview
          </Button>
        </div>
      ) : wide ? (
        <>
          {column('top').length > 0 && (
            <div className="flex min-w-0 flex-col gap-5">{render(column('top'))}</div>
          )}
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-5">{render(column('main'))}</div>
            <div className="flex min-w-0 flex-col gap-5">{render(column('side'))}</div>
          </div>
        </>
      ) : (
        <div className="flex min-w-0 flex-col gap-4">{render(visible)}</div>
      )}
      {layout.hidden.length > 0 && visible.length > 0 && (
        <p className="text-xs text-ink-muted">
          {layout.hidden.length} {layout.hidden.length === 1 ? 'section is' : 'sections are'}{' '}
          hidden.{' '}
          <button
            type="button"
            onClick={onCustomize}
            className="font-medium text-brand underline-offset-4 outline-none hover:underline focus-visible:outline-2 focus-visible:outline-brand"
          >
            Change layout
          </button>
        </p>
      )}
    </div>
  );
}

function BudgetAlerts({ data }: { data: OverviewDto }) {
  const fmt = useFormat();
  const over = data.budgets.filter((b) => b.current.status === 'over');
  const near = data.budgets.filter((b) => b.current.status === 'near_limit');
  if (over.length === 0 && near.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {over.length > 0 && (
        <InlineAlert
          tone="danger"
          title={
            over.length === 1
              ? 'A budget is over its limit'
              : `${over.length} budgets are over their limit`
          }
        >
          {over.map((b, i) => (
            <span key={b.id}>
              {i > 0 && ', '}
              <Link
                to={`/app/budgets/${b.id}`}
                className="font-medium underline-offset-2 hover:underline"
              >
                {b.name}
              </Link>{' '}
              by{' '}
              <MoneyText
                amount={b.current.remaining.slice(1)}
                currency={b.currency}
                locale={fmt.locale}
              />
            </span>
          ))}
        </InlineAlert>
      )}
      {near.length > 0 && (
        <InlineAlert
          tone="warning"
          title={
            near.length === 1
              ? 'A budget is near its limit'
              : `${near.length} budgets are near their limit`
          }
        >
          {near.map((b, i) => (
            <span key={b.id}>
              {i > 0 && ', '}
              <Link
                to={`/app/budgets/${b.id}`}
                className="font-medium underline-offset-2 hover:underline"
              >
                {b.name}
              </Link>{' '}
              (<MoneyText amount={b.current.remaining} currency={b.currency} locale={fmt.locale} />{' '}
              left)
            </span>
          ))}
        </InlineAlert>
      )}
    </div>
  );
}

const PREVIOUS_NAME: Record<OverviewPeriod, string> = {
  week: 'last week',
  month: 'last month',
  last_month: 'the month before',
  year: 'last year',
  custom: 'the period before',
};

/** "Rp 634 rb less than at this point last month" (or level, or nothing to compare). */
function spentComparison(data: OverviewDto, money: (amount: string) => string) {
  const { previous, statement } = data;
  if (signOf(previous.expenses) === 0 && signOf(statement.expenses) === 0) return null;
  const reference =
    data.period === 'custom'
      ? `the ${daysBetween(previous.from, previous.to) + 1} days before`
      : PREVIOUS_NAME[data.period];
  const when = previous.partial ? `this point ${reference}` : reference;
  const change = previous.expensesChange;
  if (signOf(change) === 0) return `Level with ${when}`;
  return `${money(change.replace(/^-/, ''))} ${change.startsWith('-') ? 'less' : 'more'} than ${when}`;
}

/**
 * A cell of the key figures panel that opens as a whole (stretched link on its
 * label). Cells sit in a grid: the lead figure first and widest, then three.
 */
const figureCell = (index: number) =>
  cn(
    '@container group relative flex min-w-0 flex-col px-5 py-5 transition-colors duration-150 sm:px-6',
    'has-[[data-card-link]:focus-visible]:outline-2 has-[[data-card-link]:focus-visible]:-outline-offset-2 has-[[data-card-link]:focus-visible]:outline-brand',
    index === 0
      ? 'col-span-2 bg-brand-soft/40 hover:bg-brand-soft/60 sm:col-span-3 lg:col-span-1 lg:border-r lg:border-line'
      : 'hover:bg-sunken/50',
    index === 1 && 'border-t border-line lg:border-t-0',
    index === 2 && 'border-l border-t border-line lg:border-t-0',
    index === 3 && 'col-span-2 border-t border-line sm:col-span-1 sm:border-l lg:border-t-0',
  );

/** The label that opens the figure's details, with a small icon to find it by. */
function FigureLabel({
  href,
  icon: Icon,
  tint,
  children,
}: {
  href: string;
  icon: typeof Wallet;
  tint: string;
  children: React.ReactNode;
}) {
  return (
    <dt className="flex items-center gap-2">
      <span
        aria-hidden
        className={cn('flex size-6 shrink-0 items-center justify-center rounded-full', tint)}
      >
        <Icon className="size-3.5" strokeWidth={2} />
      </span>
      <CardLink to={href} className="text-[13px] font-medium text-ink-muted">
        {children}
      </CardLink>
    </dt>
  );
}

/**
 * Up or down against the period before, as a percentage. Spending less reads
 * as good news. Decorative: the sentence under the figure says it in words.
 */
function SpendingDelta({ change, before }: { change: string; before: string }) {
  const base = Number(before);
  if (!(base > 0)) return null;
  const percent = Math.round((Math.abs(Number(change)) / base) * 100);
  if (percent === 0) return null;
  const less = change.startsWith('-');
  const Arrow = less ? ArrowDownRight : ArrowUpRight;
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex h-5 items-center gap-0.5 rounded-full px-1.5 text-[11px] font-semibold',
        less ? 'bg-positive-soft text-positive' : 'bg-warning-soft text-warning',
      )}
    >
      <Arrow className="size-3" strokeWidth={2.5} />
      {percent}%
    </span>
  );
}

/** A labelled bar: the label and amount on one line, the bar under them. */
function BarRow({
  label,
  amount,
  value,
  max,
  bar,
  data,
  positive,
  muted,
}: {
  label: string;
  amount: string;
  value: number;
  max: number;
  bar: string;
  data: OverviewDto;
  positive?: boolean;
  muted?: boolean;
}) {
  const fmt = useFormat();
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span className="text-ink-muted">{label}</span>
        <MoneyText
          amount={amount}
          currency={data.currency}
          locale={fmt.locale}
          sign={positive && value > 0 ? 'always' : undefined}
          tone={positive && value > 0 ? 'positive' : muted ? 'muted' : 'plain'}
          className="text-[13px] font-medium"
        />
      </div>
      <span aria-hidden className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-sunken">
        <span
          className={cn('mark-grow block h-full rounded-full', bar)}
          style={{ width: `${(value / max) * 100}%` }}
        />
      </span>
    </div>
  );
}

/** Share of money in that was kept, when there's both income and something left. */
function keptShare(data: OverviewDto) {
  const income = Number(data.statement.income);
  const net = Number(data.statement.net);
  if (!(income > 0) || !(net > 0)) return null;
  return Math.round((net / income) * 100);
}

/** Net worth over the last year, as wide as its cell. */
function WideSparkline({ values }: { values: number[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  return (
    <div ref={ref} className="w-full">
      {width > 0 && <Sparkline values={values} width={width} height={32} />}
    </div>
  );
}

function KeyFigures({ data }: { data: OverviewDto }) {
  const fmt = useFormat();
  const s = data.statement;
  const money = { currency: data.currency, locale: fmt.locale };
  const compact = (amount: string) =>
    formatMoney(amount, data.currency, { locale: fmt.locale, compact: true }).text;
  const overspent = s.net.startsWith('-');
  const nw = data.netWorth;
  const due = data.dueSoon;
  const extra = due.count - (due.next ? 1 : 0);
  const kept = keptShare(data);
  const income = Math.max(Number(s.income), 0);
  const expenses = Math.max(Number(s.expenses), 0);
  const before = Math.max(Number(data.previous.expenses), 0);
  const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
  const tileFigure = 'display mt-3 text-[clamp(20px,10cqi,26px)] leading-tight';
  const tileFoot = 'mt-auto pt-4';
  const worthChange = nw.change ? signOf(nw.change.amount) : 0;
  return (
    <section aria-labelledby="overview-key-figures" className={cn(panelClass, 'overflow-hidden')}>
      <PanelHeader
        id="overview-key-figures"
        title="Key figures"
        detail={formatRange(data.from, data.to, fmt.dateLocale)}
        link={{ href: transactionsHref(data), label: 'See transactions' }}
        className="mb-0 border-b border-line px-5 py-4 sm:px-6"
      />
      <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-[minmax(0,1.45fr)_repeat(3,minmax(0,1fr))]">
        <div className={figureCell(0)}>
          <FigureLabel
            href={transactionsHref(data)}
            icon={Wallet}
            tint={overspent ? 'bg-negative-soft text-negative' : 'bg-brand-soft text-brand'}
          >
            {overspent ? 'Overspent' : 'Left over'}
          </FigureLabel>
          {/* Sized by the cell, not the screen, so long amounts never clip. */}
          <dd className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="display text-[clamp(30px,12cqi,44px)] leading-none">
              <MoneyText amount={s.net} tone={overspent ? 'negative' : 'plain'} {...money} />
            </span>
            {kept !== null && (
              <span className="text-xs font-medium text-ink-muted">kept {kept}% of money in</span>
            )}
          </dd>
          <dd className="mt-5 flex flex-col gap-3 lg:mt-auto lg:pt-5">
            <BarRow
              label="Money in"
              amount={s.income}
              value={income}
              max={Math.max(income, expenses, 1)}
              bar="bg-chart-income"
              data={data}
              positive
            />
            <BarRow
              label="Money out"
              amount={s.expenses}
              value={expenses}
              max={Math.max(income, expenses, 1)}
              bar="bg-chart-expense"
              data={data}
            />
          </dd>
        </div>

        <div className={figureCell(1)}>
          <FigureLabel
            href={transactionsHref(data, { type: 'expense' })}
            icon={ArrowUpRight}
            tint="bg-sunken text-ink-muted"
          >
            Spent
          </FigureLabel>
          <dd className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="display text-[clamp(20px,10cqi,26px)] leading-tight">
              <MoneyText amount={s.expenses} {...money} />
            </span>
            <SpendingDelta change={data.previous.expensesChange} before={data.previous.expenses} />
          </dd>
          <dd className="mt-1 text-xs text-ink-muted">{spentComparison(data, compact)}</dd>
          {(expenses > 0 || before > 0) && (
            <dd className={cn(tileFoot, 'flex flex-col gap-2.5')}>
              <BarRow
                label={capital(PERIOD_NAME[data.period])}
                amount={s.expenses}
                value={expenses}
                max={Math.max(expenses, before, 1)}
                bar="bg-chart-expense"
                data={data}
              />
              <BarRow
                // The sentence above says it's cut to the same point.
                label={capital(PREVIOUS_NAME[data.period])}
                amount={data.previous.expenses}
                value={before}
                max={Math.max(expenses, before, 1)}
                bar="bg-chart-previous"
                data={data}
                muted
              />
            </dd>
          )}
        </div>

        <div className={figureCell(2)}>
          <FigureLabel href="/app/net-worth" icon={Scale} tint="bg-brand-soft text-brand">
            Net worth
          </FigureLabel>
          <dd className={tileFigure}>
            <MoneyText amount={nw.net} {...money} />
          </dd>
          {nw.change && (
            <dd className="mt-1 text-xs text-ink-muted">
              <span
                className={cn(
                  'font-medium',
                  worthChange > 0 ? 'text-positive' : worthChange < 0 ? 'text-negative' : '',
                )}
              >
                {nw.change.amount.startsWith('-') ? '' : '+'}
                {compact(nw.change.amount)}
              </span>{' '}
              since {formatDate(nw.change.from, fmt.dateLocale, 'short').replace(/ \d{4}$/, '')}
            </dd>
          )}
          <dd className={tileFoot}>
            <WideSparkline values={nw.trend.map((p) => Number(p.net))} />
          </dd>
        </div>

        <div className={figureCell(3)}>
          <FigureLabel
            href="/app/calendar"
            icon={CalendarClock}
            tint="bg-warning-soft text-warning"
          >
            Due in 7 days
          </FigureLabel>
          <dd className={tileFigure}>
            {/* Rp 0 would hide a payment whose amount isn't known. */}
            {due.count > 0 && due.unpricedCount === due.count ? (
              <span>{due.count} due</span>
            ) : (
              <MoneyText amount={due.total} {...money} />
            )}
          </dd>
          <dd className="mt-1 text-xs text-ink-muted">
            {due.count === 0
              ? 'Nothing due this week'
              : `${due.count} ${due.count === 1 ? 'payment' : 'payments'}`}
          </dd>
          {due.next && (
            <dd className={cn(tileFoot, 'flex items-center gap-3')}>
              <DateChip
                date={due.next.date}
                locale={fmt.dateLocale}
                tone={chipTone(fmt.today, due.next.date)}
              />
              <span className="min-w-0 text-xs text-ink-muted">
                <span className="line-clamp-2 font-medium text-ink">{due.next.label}</span>
                {formatDate(due.next.date, fmt.dateLocale, 'day')}
                {extra > 0 && ` · ${extra} more`}
                {due.unpricedCount === due.count && ' · no amount set'}
              </span>
            </dd>
          )}
        </div>
      </dl>
      <p className="border-t border-line bg-sunken/40 px-5 py-2.5 text-xs text-ink-muted sm:px-6">
        {s.transactionCount} {s.transactionCount === 1 ? 'transaction' : 'transactions'}
        {s.transferCount > 0 && (
          <>
            {' '}
            · {s.transferCount} {s.transferCount === 1 ? 'transfer' : 'transfers'} between your
            accounts, not counted
          </>
        )}
        {s.unconvertedCount > 0 && <> · {s.unconvertedCount} without a conversion, left out</>}
        {due.unpricedCount > 0 && (
          <> · {due.unpricedCount} due without an amount, not in the total</>
        )}
      </p>
    </section>
  );
}

const PERIOD_NAME: Record<OverviewPeriod, string> = {
  week: 'this week',
  month: 'this month',
  last_month: 'last month',
  year: 'this year',
  custom: 'this period',
};

/** Spending by day against the period before: the headline in words, then the chart. */
function PaceSection({ data }: { data: OverviewDto }) {
  const fmt = useFormat();
  const pace = data.pace;
  const day = (from: string, i: number) => formatDate(addDays(from, i), fmt.dateLocale, 'day');
  const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
  let body: React.ReactNode;
  if (!pace) {
    body = <p className="text-[13px] text-ink-muted">Not shown for ranges over 400 days.</p>;
  } else if ([...pace.current, ...pace.previous].every((v) => signOf(v) === 0)) {
    body = (
      <p className="text-[13px] text-ink-muted">
        No spending recorded {PERIOD_NAME[data.period]} or {PREVIOUS_NAME[data.period]} yet.
      </p>
    );
  } else {
    const last = pace.current.length - 1;
    const then = pace.previous[Math.min(Math.max(last, 0), pace.previous.length - 1)]!;
    const money = {
      currency: data.currency,
      locale: fmt.locale,
      className: 'font-semibold text-ink',
    };
    body = (
      <>
        {last >= 0 && (
          <p className="mb-4 text-[13px] text-ink-muted">
            By {day(data.from, last)}: <MoneyText amount={pace.current[last]!} {...money} /> spent.
            By the same day {PREVIOUS_NAME[data.period]}: <MoneyText amount={then} {...money} />.
          </p>
        )}
        <PaceChart
          label={`Spending ${PERIOD_NAME[data.period]} against ${PREVIOUS_NAME[data.period]}, by day`}
          days={pace.days}
          current={{
            values: pace.current,
            label: capital(PERIOD_NAME[data.period]),
            dateOf: (i) => day(data.from, i),
          }}
          previous={{
            values: pace.previous,
            label: capital(PREVIOUS_NAME[data.period]),
            dateOf: (i) => day(pace.previousFrom, i),
          }}
          dayLabel={(i) =>
            formatDate(addDays(data.from, i), fmt.dateLocale, 'short').replace(/ \d{4}$/, '')
          }
          currency={data.currency}
          locale={fmt.locale}
        />
      </>
    );
  }
  return (
    <Panel id="overview-pace" title="Spending pace">
      {body}
    </Panel>
  );
}

function SpendingSection({ data }: { data: OverviewDto }) {
  const fmt = useFormat();
  const { categories, other } = data.spending;
  const percent = (share: number) => `${Math.round(share * 100)}%`;
  const row = 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-3';
  return (
    <Panel id="overview-spending" title="Where the money went">
      {categories.length === 0 ? (
        <p className="text-ink-muted">No spending in this period.</p>
      ) : (
        <ul className={panelListClass}>
          {categories.map((c) => (
            <li key={c.categoryId} className="border-b border-line">
              <Link
                to={transactionsHref(data, { category: c.categoryId })}
                className={cn(
                  row,
                  '-mx-2 rounded-control px-2 outline-none transition-colors duration-150 hover:bg-sunken focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand',
                )}
              >
                <span className="truncate font-medium text-ink">{c.name}</span>
                <span className="text-right">
                  <MoneyText
                    amount={c.amount}
                    currency={data.currency}
                    locale={fmt.locale}
                    className="font-medium"
                  />
                  <span className="figures ml-2 inline-block w-9 text-right text-xs text-ink-muted">
                    {percent(c.share)}
                  </span>
                </span>
                <span aria-hidden className="col-span-2 h-1.5 bg-sunken">
                  <span
                    className="mark-grow block h-full bg-chart-expense"
                    style={{ width: `${c.share * 100}%` }}
                  />
                </span>
              </Link>
            </li>
          ))}
          {other && (
            <li className={cn(row, 'border-b border-line')}>
              <span className="text-ink-muted">
                {other.categoryCount} more {other.categoryCount === 1 ? 'category' : 'categories'}
              </span>
              <span className="text-right">
                <MoneyText
                  amount={other.amount}
                  currency={data.currency}
                  locale={fmt.locale}
                  tone="muted"
                />
                <span className="figures ml-2 inline-block w-9 text-right text-xs text-ink-muted">
                  {percent(other.share)}
                </span>
              </span>
              <span aria-hidden className="col-span-2 h-1.5 bg-sunken">
                <span
                  className="mark-grow block h-full bg-chart-expense/40"
                  style={{ width: `${other.share * 100}%` }}
                />
              </span>
            </li>
          )}
        </ul>
      )}
    </Panel>
  );
}

function RecentSection({ data }: { data: OverviewDto }) {
  return (
    <Panel
      id="overview-recent"
      title="Recent transactions"
      link={{ href: '/app/transactions?period=all', label: 'All transactions' }}
    >
      {data.recent.length === 0 ? (
        <p className="text-ink-muted">Nothing recorded up to today.</p>
      ) : (
        <TransactionLedger label="Recent transactions" transactions={data.recent} />
      )}
    </Panel>
  );
}

/** A friendly empty state inside a panel: what goes here, and how to start. */
function PanelEmpty({ text, link }: { text: string; link: { href: string; label: string } }) {
  return (
    <div className="rounded-control border border-dashed border-line-strong px-4 py-5 text-center">
      <p className="text-[13px] text-ink-muted">{text}</p>
      <TextLink href={link.href} className="mt-2 inline-block text-[13px]">
        {link.label}
      </TextLink>
    </div>
  );
}

/** Recurring dates in the next 7 days, and anything waiting for confirmation. */
function UpcomingSection({ data }: { data: OverviewDto }) {
  const fmt = useFormat();
  return (
    <Panel
      id="overview-upcoming"
      title="Coming up"
      link={{ href: '/app/recurring', label: 'Recurring' }}
    >
      {data.pendingConfirmations > 0 && (
        <InlineAlert
          tone="info"
          title={`${data.pendingConfirmations} waiting for you`}
          className="mb-3"
        >
          <Link to="/app/recurring" className="font-medium underline-offset-2 hover:underline">
            Check the amounts
          </Link>{' '}
          before they’re recorded.
        </InlineAlert>
      )}
      {data.upcoming.length === 0 ? (
        <PanelEmpty
          text="Nothing scheduled in the next 7 days."
          link={{ href: '/app/recurring', label: 'Set up a recurring transaction' }}
        />
      ) : (
        <ul className={panelListClass}>
          {data.upcoming.map((item) => (
            <li key={`${item.href}-${item.date}`} className="border-b border-line">
              <Link
                to={item.href}
                className="-mx-2 flex items-center justify-between gap-4 rounded-control px-2 py-2.5 outline-none transition-colors duration-150 hover:bg-sunken focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <DateChip
                    date={item.date}
                    locale={fmt.dateLocale}
                    tone={chipTone(fmt.today, item.date)}
                  />
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-ink">{item.label}</span>
                    <span className="block text-xs text-ink-muted">
                      {dayLabel(item.date, fmt)}
                      {item.confirmFirst && ' · confirm first'}
                      {item.kind === 'debt' && item.amount && ' · minimum'}
                    </span>
                  </span>
                </span>
                {item.amount && (
                  <SignedAmount
                    amount={item.amount}
                    currency={item.currency}
                    type={item.type}
                    className="shrink-0 text-[13px] font-medium"
                  />
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function BudgetsSection({ data }: { data: OverviewDto }) {
  const fmt = useFormat();
  const shown = data.budgets.slice(0, 4);
  const more = data.budgets.length - shown.length;
  return (
    <Panel
      id="overview-budgets"
      title="Budgets"
      link={
        data.budgets.length > 0
          ? {
              href: '/app/budgets',
              label: more > 0 ? `All ${data.budgets.length}` : 'All budgets',
            }
          : undefined
      }
    >
      {shown.length === 0 ? (
        <PanelEmpty
          text="Set a limit for a category and see your pace against it here."
          link={{ href: '/app/budgets', label: 'Create a budget' }}
        />
      ) : (
        <ul className={panelListClass}>
          {shown.map((b) => (
            <li key={b.id} className="border-b border-line">
              <div className={cn(cardRowClass, 'py-3.5')}>
                <BudgetMeter
                  href={`/app/budgets/${b.id}`}
                  name={b.name}
                  subtitle={categoryNames(b.categories)}
                  spent={b.current.spent}
                  limit={b.current.limit}
                  remaining={b.current.remaining}
                  currency={b.currency}
                  locale={fmt.locale}
                  elapsed={b.current.elapsed}
                  daysLeft={b.current.daysLeft}
                  status={b.current.status}
                  state={b.current.state}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function GoalsSection({ data }: { data: OverviewDto }) {
  if (data.goals.length === 0) return null;
  return (
    <Panel id="overview-goals" title="Goals" link={{ href: '/app/goals', label: 'All goals' }}>
      <ul className={panelListClass}>
        {data.goals.map((g) => (
          <GoalRow key={g.id} goal={g} compact />
        ))}
      </ul>
    </Panel>
  );
}

function AccountsSection({ data }: { data: OverviewDto }) {
  const fmt = useFormat();
  const { list } = data.accounts;
  const worth = data.netWorth;
  const money = { currency: worth.currency, locale: fmt.locale };
  const hasLiabilities = signOf(worth.liabilities) !== 0;
  const hasEstimates = worth.estimateCount > 0;
  const change = worth.change ? signOf(worth.change.amount) : 0;
  return (
    <Panel
      id="overview-accounts"
      title="Accounts"
      link={{ href: '/app/accounts', label: 'All accounts' }}
    >
      <div className="@container">
        <Link
          to="/app/net-worth"
          className="rounded-control text-[13px] font-medium text-ink-muted underline-offset-4 outline-none transition-colors hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          Net worth
        </Link>
        <p className="display mt-0.5 text-[clamp(22px,11cqi,30px)] leading-tight">
          <MoneyText
            amount={worth.net}
            {...money}
            tone={worth.net.startsWith('-') ? 'negative' : 'plain'}
          />
        </p>
        {worth.change && (
          <p className="mt-0.5 text-xs text-ink-muted">
            {change === 0 ? (
              'No change'
            ) : (
              <MoneyText
                amount={worth.change.amount}
                {...money}
                sign="always"
                tone={change > 0 ? 'positive' : 'negative'}
              />
            )}{' '}
            since {formatDate(worth.change.from, fmt.dateLocale)}
          </p>
        )}
      </div>
      {(hasLiabilities || hasEstimates) && (
        <dl className="mt-4 flex flex-col gap-1.5 rounded-control bg-sunken/60 px-3 py-2.5 text-[13px]">
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-ink-muted">{hasEstimates ? 'In accounts' : 'Assets'}</dt>
            <dd className="font-medium">
              <MoneyText amount={worth.inAccounts} {...money} />
            </dd>
          </div>
          {hasEstimates && (
            <div className="flex items-baseline justify-between gap-4">
              <dt className="flex items-center gap-1.5 text-ink-muted">
                Estimated assets <Tag>Estimate</Tag>
              </dt>
              <dd className="font-medium">
                <MoneyText amount={worth.estimated} {...money} />
              </dd>
            </div>
          )}
          {hasLiabilities && (
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-ink-muted">Owed</dt>
              <dd className="font-medium">
                <MoneyText amount={`-${worth.liabilities.replace(/^-/, '')}`} {...money} />
              </dd>
            </div>
          )}
        </dl>
      )}
      {signOf(data.earmarks.allocated) > 0 && (
        <p
          className={cn(
            'mt-2 text-xs',
            data.earmarks.overAllocated ? 'text-negative' : 'text-ink-muted',
          )}
        >
          Of which{' '}
          <MoneyText
            amount={data.earmarks.allocated}
            {...money}
            tone={data.earmarks.overAllocated ? 'negative' : 'muted'}
          />{' '}
          is set aside for goals
          {data.earmarks.overAllocated && ', more than your accounts hold'}.
        </p>
      )}
      <ul className={cn('mt-3', panelListClass)}>
        {list.slice(0, 5).map((a) => (
          <li key={a.id} className="border-b border-line">
            <Link
              to={`/app/accounts/${a.id}`}
              className="-mx-2 flex items-center justify-between gap-3 rounded-control px-2 py-2 outline-none transition-colors duration-150 hover:bg-sunken focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <AccountKindIcon kind={a.kind} size="sm" />
                <span className="truncate text-ink">{a.name}</span>
              </span>
              <AccountBalance
                balance={a.balance}
                accountClass={a.class}
                currency={a.currency}
                locale={fmt.locale}
                className="text-[13px] font-medium"
              />
            </Link>
          </li>
        ))}
      </ul>
      {list.length > 5 && <p className="mt-2 text-xs text-ink-muted">and {list.length - 5} more</p>}
    </Panel>
  );
}

function GettingStarted({ data }: { data: OverviewDto }) {
  const dialog = useTransactionDialog();
  const steps = [
    {
      done: data.accounts.list.length > 0,
      title: 'Add the accounts you use',
      body: 'Bank accounts, cash, e-wallets, and cards or loans you owe on.',
      action: (
        <TextLink href="/app/accounts" className="text-[13px]">
          {data.accounts.list.length > 0 ? 'Add another account' : 'Add an account'}
        </TextLink>
      ),
    },
    {
      done: false,
      title: 'Record your first transaction',
      body: 'Income, spending, or a transfer between your accounts.',
      action: (
        <Button size="sm" variant="primary" onPress={() => dialog.openNew()}>
          <Plus aria-hidden className="size-3.5" strokeWidth={2} />
          New transaction
        </Button>
      ),
    },
    {
      done: data.budgets.length > 0,
      title: 'Set a budget',
      body: 'A monthly limit for groceries or eating out, with a pace marker.',
      action: (
        <TextLink href="/app/budgets" className="text-[13px]">
          Create a budget
        </TextLink>
      ),
    },
  ];
  return (
    <Panel id="overview-start" title="Get started">
      <p className="mb-2 max-w-prose text-ink-muted">
        This page fills in as you record transactions: money in and out, where it went, and how your
        budgets are pacing.
      </p>
      <ol className={panelListClass}>
        {steps.map((step, i) => (
          <li key={step.title} className="flex gap-3 border-b border-line py-4">
            <span
              aria-hidden
              className={cn(
                'flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold',
                step.done
                  ? 'border-brand bg-brand text-brand-ink'
                  : 'border-line-strong text-ink-muted',
              )}
            >
              {step.done ? <Check className="size-3.5" strokeWidth={2.5} /> : i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-medium text-ink">
                {step.title}
                {step.done && <span className="sr-only"> (done)</span>}
              </p>
              <p className="mt-0.5 text-[13px] text-ink-muted">{step.body}</p>
              <div className="mt-2">{step.action}</div>
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
