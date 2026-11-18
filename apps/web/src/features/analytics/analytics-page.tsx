import { useState } from 'react';
import { RotateCw } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import {
  ANALYTICS_RANGES,
  type AmountChange,
  type AnalyticsDto,
  type AnalyticsRange,
} from '@monvora/shared';
import { ColumnChart } from '@/components/charts/column-chart';
import { Sparkline } from '@/components/charts/sparkline';
import { MoneyText } from '@/components/money/money-text';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/choice';
import { InlineAlert, Skeleton } from '@/components/ui/feedback';
import { Select, SelectItem } from '@/components/ui/select';
import { cn } from '@/lib/cn';
import { formatMonth, formatRange } from '@/lib/dates';
import { signOf } from '@/lib/money';
import { useFormat } from '../me/api';
import { Page } from '../shell/app-shell';
import { useAnalytics } from './api';

const RANGE_OPTIONS = ANALYTICS_RANGES.map((n) => ({ id: String(n), label: `${n} months` }));
const VIEWS = [
  { id: 'chart', label: 'Chart' },
  { id: 'table', label: 'Table' },
] as const;

function readRange(value: string | null): AnalyticsRange {
  const n = Number(value);
  return (ANALYTICS_RANGES as readonly number[]).includes(n) ? (n as AnalyticsRange) : 12;
}

export function AnalyticsPage() {
  const [params, setParams] = useSearchParams();
  const months = readRange(params.get('months'));
  const month = /^\d{4}-\d{2}$/.test(params.get('month') ?? '') ? params.get('month')! : undefined;
  const analytics = useAnalytics({ months, month });
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value === null) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };
  const fmt = useFormat();
  const data = analytics.data;

  return (
    <Page
      wide
      title="Analytics"
      description="Where your money comes from and where it goes, month by month. Transfers between your accounts are never counted as income or spending."
      actions={
        <SegmentedControl
          label="Range"
          options={RANGE_OPTIONS}
          value={String(months)}
          onChange={(v) => set('months', v === '12' ? null : v)}
        />
      }
    >
      {analytics.isPending && (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading analytics">
          <Skeleton className="h-56 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      )}
      {analytics.isError && (
        <InlineAlert
          tone="danger"
          title="Couldn’t load analytics"
          action={
            <Button size="sm" variant="secondary" onPress={() => void analytics.refetch()}>
              <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
              Retry
            </Button>
          }
        >
          {analytics.error.message}
        </InlineAlert>
      )}
      {data && (
        <div className="flex flex-col gap-12">
          <MonthByMonth data={data} />
          <Performance data={data} />
          <Comparison
            data={data}
            onMonth={(m) => set('month', m === data.today.slice(0, 7) ? null : m)}
            locale={fmt.dateLocale}
          />
          <TopCategories data={data} />
        </div>
      )}
    </Page>
  );
}

function SectionHeading({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
      <h2 id={id} className="display text-[17px] leading-tight text-ink">
        {title}
      </h2>
      {children}
    </div>
  );
}

const percentFormat = (locale: string, signed = false) =>
  new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 0,
    ...(signed ? { signDisplay: 'exceptZero' as const } : {}),
  });

function MonthByMonth({ data }: { data: AnalyticsDto }) {
  const fmt = useFormat();
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const money = { currency: data.currency, locale: fmt.locale };
  const columns = data.months.map((m) => formatMonth(m.month, fmt.dateLocale, 'short'));
  const titles = data.months.map(
    (m) => `${formatMonth(m.month, fmt.dateLocale)}${m.partial ? ', so far' : ''}`,
  );
  const empty = data.months.every((m) => m.transactionCount === 0);
  const pct = percentFormat(fmt.locale);
  return (
    <section aria-labelledby="analytics-months">
      <SectionHeading id="analytics-months" title="Month by month">
        {!empty && (
          <SegmentedControl
            label="Show months as"
            options={VIEWS}
            value={view}
            onChange={(v) => setView(v as 'chart' | 'table')}
          />
        )}
      </SectionHeading>
      {empty ? (
        <p className="border-t border-line-strong py-6 text-ink-muted">
          Nothing recorded in the last {data.range} months yet. Income and spending show up here as
          you add transactions.
        </p>
      ) : view === 'chart' ? (
        <div className="flex flex-col gap-8 border-t border-line-strong pt-4">
          <div>
            <h3 className="mb-2 text-[13px] font-medium text-ink">Income and spending</h3>
            <ColumnChart
              label={`Income and spending, last ${data.range} months`}
              columns={columns}
              titles={titles}
              currency={data.currency}
              locale={fmt.locale}
              series={[
                {
                  key: 'income',
                  label: 'Income',
                  fill: 'fill-chart-income',
                  swatch: 'bg-chart-income',
                  values: data.months.map((m) => m.income),
                },
                {
                  key: 'expenses',
                  label: 'Spending',
                  fill: 'fill-chart-expense',
                  swatch: 'bg-chart-expense',
                  values: data.months.map((m) => m.expenses),
                },
              ]}
            />
          </div>
          <div>
            <h3 className="mb-2 text-[13px] font-medium text-ink">Cash flow (income − spending)</h3>
            <ColumnChart
              label={`Cash flow, last ${data.range} months`}
              columns={columns}
              titles={titles}
              currency={data.currency}
              locale={fmt.locale}
              height={180}
              series={[
                {
                  key: 'net',
                  label: 'Left over',
                  fill: 'fill-brand',
                  swatch: 'bg-brand',
                  values: data.months.map((m) => m.net),
                },
              ]}
            />
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <caption className="sr-only">Income, spending and cash flow by month</caption>
            <thead>
              <tr className="border-b border-line-strong text-left text-xs text-ink-muted">
                <th scope="col" className="py-2 pr-3 font-medium">
                  Month
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">
                  Income
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">
                  Spending
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">
                  Left over
                </th>
                <th scope="col" className="py-2 text-right font-medium">
                  Saved
                </th>
              </tr>
            </thead>
            <tbody>
              {[...data.months].reverse().map((m) => (
                <tr key={m.month} className="border-b border-line">
                  <th
                    scope="row"
                    className="whitespace-nowrap py-2 pr-3 text-left font-normal text-ink"
                  >
                    {formatMonth(m.month, fmt.dateLocale)}
                    {m.partial && <span className="text-ink-muted"> (so far)</span>}
                  </th>
                  <td className="py-2 pr-3 text-right">
                    <MoneyText amount={m.income} {...money} />
                  </td>
                  <td className="py-2 pr-3 text-right">
                    <MoneyText amount={m.expenses} {...money} />
                  </td>
                  <td className="py-2 pr-3 text-right font-medium">
                    <MoneyText
                      amount={m.net}
                      {...money}
                      tone={signOf(m.net) < 0 ? 'negative' : 'plain'}
                    />
                  </td>
                  <td className="figures py-2 text-right text-ink-muted">
                    {m.savingsRate === null ? '–' : pct.format(m.savingsRate)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data.unconvertedCount > 0 && (
        <p className="mt-2 text-xs text-ink-muted">
          {data.unconvertedCount === 1
            ? 'One transaction is'
            : `${data.unconvertedCount} transactions are`}{' '}
          left out because no exchange rate was available when recorded.
        </p>
      )}
    </section>
  );
}

function Figure({
  label,
  children,
  note,
}: {
  label: string;
  children: React.ReactNode;
  note?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-line py-3">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="display text-[22px] leading-tight">{children}</dd>
      {note && <dd className="text-xs text-ink-muted">{note}</dd>}
    </div>
  );
}

function Performance({ data }: { data: AnalyticsDto }) {
  const fmt = useFormat();
  const p = data.performance;
  const money = { currency: data.currency, locale: fmt.locale };
  const pct = percentFormat(fmt.locale);
  const complete = data.months.filter((m) => !m.partial).slice(-p.monthsWithData);
  return (
    <section aria-labelledby="analytics-performance">
      <SectionHeading id="analytics-performance" title="How you’ve done" />
      {p.monthsWithData === 0 ? (
        <p className="border-t border-line-strong py-6 text-ink-muted">
          Averages and your best month appear after your first complete month of records.
        </p>
      ) : (
        <>
          <dl className="grid gap-x-8 border-t border-line-strong sm:grid-cols-2 lg:grid-cols-4">
            <Figure label="Average income">
              <MoneyText amount={p.averageIncome!} {...money} />
            </Figure>
            <Figure label="Average spending">
              <MoneyText amount={p.averageExpenses!} {...money} />
            </Figure>
            <Figure label="Average left over">
              <MoneyText
                amount={p.averageNet!}
                {...money}
                tone={signOf(p.averageNet!) < 0 ? 'negative' : 'plain'}
              />
            </Figure>
            <Figure label="Saved of income">
              {p.savingsRate === null ? (
                <span className="text-ink-muted">–</span>
              ) : (
                pct.format(p.savingsRate)
              )}
            </Figure>
            {p.bestMonth && (
              <Figure label="Best month" note={formatMonth(p.bestMonth.month, fmt.dateLocale)}>
                <MoneyText amount={p.bestMonth.net} {...money} sign="always" />
              </Figure>
            )}
            {p.worstMonth && (
              <Figure label="Toughest month" note={formatMonth(p.worstMonth.month, fmt.dateLocale)}>
                <MoneyText
                  amount={p.worstMonth.net}
                  {...money}
                  sign="always"
                  tone={signOf(p.worstMonth.net) < 0 ? 'negative' : 'plain'}
                />
              </Figure>
            )}
            <Figure label="Months with money left over">
              {p.positiveMonths} of {p.monthsWithData}
            </Figure>
            <Figure label="Left over in total">
              <MoneyText
                amount={p.totalNet}
                {...money}
                tone={signOf(p.totalNet) < 0 ? 'negative' : 'plain'}
              />
            </Figure>
          </dl>
          <p className="mt-2 text-xs text-ink-muted">
            {/* Every complete month in the range has data: recording may have started earlier. */}
            {p.monthsWithData === data.range - 1 ? 'Over the last ' : 'Over the '}
            {p.monthsWithData === 1 ? 'complete month' : `${p.monthsWithData} complete months`}
            {p.monthsWithData < data.range - 1 && ' since you started recording'}
            {complete.length > 0 &&
              ` (${formatMonth(complete[0]!.month, fmt.dateLocale, 'shortYear')}${
                complete.length > 1
                  ? ` – ${formatMonth(complete.at(-1)!.month, fmt.dateLocale, 'shortYear')}`
                  : ''
              })`}
            . The running month isn’t included.
          </p>
        </>
      )}
    </section>
  );
}

function ChangeLine({
  change,
  currency,
  label,
}: {
  change: AmountChange;
  currency: AnalyticsDto['currency'];
  label: string;
}) {
  const fmt = useFormat();
  const pct = percentFormat(fmt.locale, true);
  if (signOf(change.amount) === 0) return <span>No change {label}</span>;
  return (
    <span>
      <MoneyText
        amount={change.amount}
        currency={currency}
        locale={fmt.locale}
        sign="always"
        tone="muted"
      />
      {change.percent !== null && ` (${pct.format(change.percent)})`} {label}
    </span>
  );
}

function Comparison({
  data,
  onMonth,
  locale,
}: {
  data: AnalyticsDto;
  onMonth: (month: string) => void;
  locale: string;
}) {
  const fmt = useFormat();
  const f = data.focus;
  const money = { currency: data.currency, locale: fmt.locale };
  const prevLabel = `vs ${formatMonth(f.previous.month, locale, 'short')}`;
  const percent = (share: number) => `${Math.round(share * 100)}%`;
  const options = [...data.months].reverse().map((m) => m.month);
  if (!options.includes(f.month)) options.push(f.month);
  const href = (categoryId: string) =>
    `/app/transactions?${new URLSearchParams({ period: 'custom', from: f.from, to: f.to, category: categoryId })}`;
  return (
    <section aria-labelledby="analytics-compare">
      <SectionHeading
        id="analytics-compare"
        title={`${formatMonth(f.month, locale)} compared with ${formatMonth(f.previous.month, locale)}`}
      >
        <Select
          label="Month"
          hideLabel
          selectedKey={f.month}
          onSelectionChange={(key) => key && onMonth(String(key))}
          className="w-48"
        >
          {options.map((m) => (
            <SelectItem key={m} id={m}>
              {formatMonth(m, locale)}
            </SelectItem>
          ))}
        </Select>
      </SectionHeading>
      {f.partial && (
        <p className="-mt-1 mb-3 text-xs text-ink-muted">
          So far: {formatRange(f.from, data.today, locale)} against the same days of last month (
          {formatRange(f.previous.from, f.previous.to, locale)}).
        </p>
      )}
      <dl className="grid gap-x-8 border-t border-line-strong sm:grid-cols-3">
        <Figure
          label="Income"
          note={<ChangeLine change={f.changes.income} currency={data.currency} label={prevLabel} />}
        >
          <MoneyText amount={f.income} {...money} />
        </Figure>
        <Figure
          label="Spending"
          note={
            <ChangeLine change={f.changes.expenses} currency={data.currency} label={prevLabel} />
          }
        >
          <MoneyText amount={f.expenses} {...money} />
        </Figure>
        <Figure
          label="Left over"
          note={<ChangeLine change={f.changes.net} currency={data.currency} label={prevLabel} />}
        >
          <MoneyText amount={f.net} {...money} tone={signOf(f.net) < 0 ? 'negative' : 'plain'} />
        </Figure>
      </dl>

      <h3 className="mb-1 mt-6 text-[13px] font-medium text-ink">Where the money went</h3>
      {f.categories.length === 0 ? (
        <p className="border-t border-line-strong py-5 text-ink-muted">
          No spending in either month.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <caption className="sr-only">
              Spending by category, {formatMonth(f.month, locale)} against{' '}
              {formatMonth(f.previous.month, locale)}
            </caption>
            <thead>
              <tr className="border-b border-line-strong text-left text-xs text-ink-muted">
                <th scope="col" className="py-2 pr-3 font-medium">
                  Category
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">
                  {formatMonth(f.month, locale, 'short')}
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-medium max-sm:hidden">
                  {formatMonth(f.previous.month, locale, 'short')}
                </th>
                <th scope="col" className="py-2 text-right font-medium">
                  Change
                </th>
              </tr>
            </thead>
            <tbody>
              {f.categories.map((c) => (
                <tr key={c.categoryId} className="border-b border-line align-top">
                  <th scope="row" className="py-2.5 pr-3 text-left font-normal">
                    <Link
                      to={href(c.categoryId)}
                      className="font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink"
                    >
                      {c.name}
                    </Link>
                    <span aria-hidden className="mt-1.5 block h-1 max-w-56 bg-sunken">
                      <span
                        className="mark-grow block h-full bg-chart-expense"
                        style={{ width: `${c.share * 100}%` }}
                      />
                    </span>
                  </th>
                  <td className="py-2.5 pr-3 text-right">
                    <MoneyText
                      amount={c.amount}
                      {...money}
                      tone={signOf(c.amount) === 0 ? 'muted' : 'plain'}
                    />
                    <span className="figures block text-xs text-ink-muted">{percent(c.share)}</span>
                  </td>
                  <td className="py-2.5 pr-3 text-right max-sm:hidden">
                    <MoneyText amount={c.previous} {...money} tone="muted" />
                  </td>
                  <td className="py-2.5 text-right text-ink-muted">
                    {signOf(c.change.amount) === 0 ? (
                      '–'
                    ) : (
                      <>
                        <MoneyText amount={c.change.amount} {...money} sign="always" tone="muted" />
                        {c.change.percent !== null && (
                          <span className="figures block text-xs">
                            {percentFormat(fmt.locale, true).format(c.change.percent)}
                          </span>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function TopCategories({ data }: { data: AnalyticsDto }) {
  const fmt = useFormat();
  const money = { currency: data.currency, locale: fmt.locale };
  const percent = (share: number) => `${Math.round(share * 100)}%`;
  return (
    <section aria-labelledby="analytics-top">
      <SectionHeading
        id="analytics-top"
        title={`Top spending categories, last ${data.range} months`}
      />
      {data.topCategories.length === 0 ? (
        <p className="border-t border-line-strong py-5 text-ink-muted">
          No spending recorded in this range.
        </p>
      ) : (
        <ol className="border-t border-line-strong" aria-label="Top spending categories">
          {data.topCategories.map((c, i) => (
            <li
              key={c.categoryId}
              className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-x-3 border-b border-line py-3 sm:grid-cols-[1.5rem_minmax(0,1fr)_auto_auto]"
            >
              <span className="figures text-xs text-ink-muted">{i + 1}</span>
              <span className="min-w-0">
                <span className="block truncate font-medium text-ink">{c.name}</span>
                <span className="block text-xs text-ink-muted">
                  {percent(c.share)} of spending
                  {c.monthlyAverage && (
                    <>
                      {' · '}
                      <MoneyText amount={c.monthlyAverage} {...money} tone="muted" /> a month on
                      average
                    </>
                  )}
                </span>
              </span>
              <span className={cn('max-sm:hidden')}>
                <Sparkline values={c.series.map(Number)} />
              </span>
              <MoneyText amount={c.total} {...money} className="text-right font-medium" />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
