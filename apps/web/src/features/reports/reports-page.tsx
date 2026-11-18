import { Printer, RotateCw } from 'lucide-react';
import { useSearchParams } from 'react-router';
import {
  ACCOUNT_KIND_LABELS,
  type AmountChange,
  type CurrencyCode,
  type ReportDto,
  type ReportPeriod,
} from '@monvora/shared';
import { MoneyText } from '@/components/money/money-text';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/choice';
import { InlineAlert, Skeleton } from '@/components/ui/feedback';
import { Select, SelectItem } from '@/components/ui/select';
import { cn } from '@/lib/cn';
import { formatDate, formatMonth, formatRange } from '@/lib/dates';
import { signOf } from '@/lib/money';
import { useFormat } from '../me/api';
import { Page } from '../shell/app-shell';
import { useReport } from './api';

const PERIODS = [
  { id: 'month', label: 'Monthly' },
  { id: 'year', label: 'Yearly' },
] as const;

const STATUS_LABELS = {
  on_track: 'On track',
  spending_fast: 'Spending fast',
  near_limit: 'Near limit',
  over: 'Over',
} as const;

function monthsBack(current: string, count: number) {
  const [y, m] = current.split('-').map(Number) as [number, number];
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  });
}

export function ReportsPage() {
  const [params, setParams] = useSearchParams();
  const period: ReportPeriod = params.get('period') === 'year' ? 'year' : 'month';
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.get('month') ?? '')
    ? params.get('month')!
    : undefined;
  const year = /^\d{4}$/.test(params.get('year') ?? '') ? Number(params.get('year')) : undefined;
  const report = useReport(period === 'month' ? { period, month } : { period, year });
  const fmt = useFormat();
  const set = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) {
      if (v === null) p.delete(k);
      else p.set(k, v);
    }
    setParams(p, { replace: true });
  };
  const thisMonth = fmt.today.slice(0, 7);
  const thisYear = Number(fmt.today.slice(0, 4));

  return (
    <Page
      printable
      title="Reports"
      description="Monthly and yearly statements of your finances, ready to print or save as PDF."
      actions={
        <Button variant="primary" onPress={() => window.print()} isDisabled={!report.data}>
          <Printer aria-hidden className="size-4" strokeWidth={2} />
          Print or save as PDF
        </Button>
      }
    >
      <div className="mb-8 flex flex-wrap items-end gap-3 print:hidden">
        <SegmentedControl
          label="Report type"
          options={PERIODS}
          value={period}
          onChange={(v) => set({ period: v === 'year' ? 'year' : null, month: null, year: null })}
        />
        {period === 'month' ? (
          <Select
            label="Month"
            hideLabel
            className="w-48"
            selectedKey={month ?? thisMonth}
            onSelectionChange={(key) =>
              key && set({ month: key === thisMonth ? null : String(key) })
            }
          >
            {monthsBack(thisMonth, 24).map((m) => (
              <SelectItem key={m} id={m}>
                {formatMonth(m, fmt.dateLocale)}
              </SelectItem>
            ))}
          </Select>
        ) : (
          <Select
            label="Year"
            hideLabel
            className="w-32"
            selectedKey={String(year ?? thisYear)}
            onSelectionChange={(key) =>
              key && set({ year: Number(key) === thisYear ? null : String(key) })
            }
          >
            {Array.from({ length: 6 }, (_, i) => String(thisYear - i)).map((y) => (
              <SelectItem key={y} id={y}>
                {y}
              </SelectItem>
            ))}
          </Select>
        )}
      </div>
      {report.isPending && (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading report">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      )}
      {report.isError && (
        <InlineAlert
          tone="danger"
          title="Couldn’t load the report"
          action={
            <Button size="sm" variant="secondary" onPress={() => void report.refetch()}>
              <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
              Retry
            </Button>
          }
        >
          {report.error.message}
        </InlineAlert>
      )}
      {report.data && <Report data={report.data} />}
    </Page>
  );
}

function Section({
  id,
  title,
  children,
  keep,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
  keep?: boolean;
}) {
  return (
    <section aria-labelledby={id} className={cn('mt-10 first:mt-0', keep && 'print-keep')}>
      <h2 id={id} className="mb-2 display text-[17px] leading-tight text-ink">
        {title}
      </h2>
      {children}
    </section>
  );
}

const th = 'py-2 pr-3 text-xs font-medium text-ink-muted last:pr-0';
const td = 'py-2 pr-3 align-top last:pr-0';

function Change({ change, currency }: { change: AmountChange; currency: CurrencyCode }) {
  const fmt = useFormat();
  if (signOf(change.amount) === 0) return <span className="text-ink-muted">No change</span>;
  const pct =
    change.percent === null
      ? ''
      : ` (${new Intl.NumberFormat(fmt.locale, { style: 'percent', maximumFractionDigits: 0, signDisplay: 'exceptZero' }).format(change.percent)})`;
  return (
    <span className="text-ink-muted">
      <MoneyText
        amount={change.amount}
        currency={currency}
        locale={fmt.locale}
        sign="always"
        tone="muted"
      />
      {pct}
    </span>
  );
}

function Report({ data }: { data: ReportDto }) {
  const fmt = useFormat();
  const money = { currency: data.currency, locale: fmt.locale };
  const monthly = data.period === 'month';
  const title = monthly
    ? `Monthly report · ${formatMonth(data.key, fmt.dateLocale)}`
    : `Annual report · ${data.key}`;
  const prevLabel = monthly
    ? formatMonth(data.previous.from.slice(0, 7), fmt.dateLocale)
    : data.previous.from.slice(0, 4);
  const pct = (n: number | null) =>
    n === null
      ? '–'
      : new Intl.NumberFormat(fmt.locale, { style: 'percent', maximumFractionDigits: 0 }).format(n);
  const share = (n: number) => `${Math.round(n * 100)}%`;
  const s = data.summary;

  return (
    <article aria-label={title} className="text-[13px]">
      <header className="print-keep border-b-2 border-ink pb-4">
        <p className="text-xs font-medium tracking-wide text-ink-muted uppercase">Monvora</p>
        <h2 className="display mt-1 text-[30px] leading-tight text-ink">{title}</h2>
        <p className="mt-1 text-ink-muted">
          {data.owner} · {formatRange(data.from, data.to, fmt.dateLocale)}
          {data.partial && ` · to ${formatDate(data.today, fmt.dateLocale)}, still running`}
        </p>
        <p className="mt-0.5 text-xs text-ink-muted">
          Amounts in {data.currency} unless shown otherwise · generated{' '}
          {new Intl.DateTimeFormat(fmt.dateLocale, {
            dateStyle: 'medium',
            timeStyle: 'short',
          }).format(new Date(data.generatedAt))}
        </p>
      </header>

      <div className="mt-8">
        <Section id="report-summary" title="Summary" keep>
          <table className="w-full">
            <caption className="sr-only">
              Income, spending and what was left, against {prevLabel}
            </caption>
            <thead>
              <tr className="border-b border-line-strong text-left">
                <th scope="col" className={th} />
                <th scope="col" className={cn(th, 'text-right')}>
                  This {monthly ? 'month' : 'year'}
                </th>
                <th scope="col" className={cn(th, 'text-right')}>
                  {prevLabel}
                  {data.previous.partial ? ' (same days)' : ''}
                </th>
                <th scope="col" className={cn(th, 'text-right')}>
                  Change
                </th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ['Income', s.income, data.previous.income, data.previous.changes.income],
                  ['Spending', s.expenses, data.previous.expenses, data.previous.changes.expenses],
                ] as const
              ).map(([label, value, previous, change]) => (
                <tr key={label} className="border-b border-line">
                  <th scope="row" className={cn(td, 'text-left font-normal text-ink')}>
                    {label}
                  </th>
                  <td className={cn(td, 'text-right')}>
                    <MoneyText amount={value} {...money} />
                  </td>
                  <td className={cn(td, 'text-right')}>
                    <MoneyText amount={previous} {...money} tone="muted" />
                  </td>
                  <td className={cn(td, 'text-right')}>
                    <Change change={change} currency={data.currency} />
                  </td>
                </tr>
              ))}
              <tr className="border-b-2 border-line-strong font-semibold">
                <th scope="row" className={cn(td, 'text-left text-ink')}>
                  Left over
                </th>
                <td className={cn(td, 'text-right')}>
                  <MoneyText
                    amount={s.net}
                    {...money}
                    tone={signOf(s.net) < 0 ? 'negative' : 'plain'}
                  />
                </td>
                <td className={cn(td, 'text-right font-normal')}>
                  <MoneyText amount={data.previous.net} {...money} tone="muted" />
                </td>
                <td className={cn(td, 'text-right font-normal')}>
                  <Change change={data.previous.changes.net} currency={data.currency} />
                </td>
              </tr>
            </tbody>
          </table>
          <dl className="mt-3 grid grid-cols-2 gap-x-8 gap-y-1 text-ink-muted sm:grid-cols-4">
            <div>
              <dt className="text-xs">Saved of income</dt>
              <dd className="font-medium text-ink">{pct(s.savingsRate)}</dd>
            </div>
            <div>
              <dt className="text-xs">Transactions</dt>
              <dd className="font-medium text-ink">{s.transactionCount}</dd>
            </div>
            <div>
              <dt className="text-xs">Transfers (not counted)</dt>
              <dd className="font-medium text-ink">{s.transferCount}</dd>
            </div>
            <div>
              <dt className="text-xs">Net worth change</dt>
              <dd className="font-medium">
                <MoneyText
                  amount={data.netWorth.change}
                  {...money}
                  sign="always"
                  tone={signOf(data.netWorth.change) < 0 ? 'negative' : 'plain'}
                />
              </dd>
            </div>
          </dl>
          {s.unconvertedCount > 0 && (
            <p className="mt-2 text-xs text-ink-muted">
              {s.unconvertedCount}{' '}
              {s.unconvertedCount === 1 ? 'transaction is' : 'transactions are'} left out of the
              totals: no exchange rate was available when recorded.
            </p>
          )}
        </Section>

        <Section id="report-networth" title="Net worth" keep>
          <table className="w-full">
            <tbody>
              <tr className="border-y border-line">
                <th scope="row" className={cn(td, 'text-left font-normal text-ink')}>
                  {formatDate(data.netWorth.start.date, fmt.dateLocale, 'long')}
                </th>
                <td className={cn(td, 'text-right')}>
                  <MoneyText amount={data.netWorth.start.net} {...money} />
                </td>
              </tr>
              <tr className="border-b border-line">
                <th scope="row" className={cn(td, 'text-left font-normal text-ink')}>
                  {formatDate(data.netWorth.end.date, fmt.dateLocale, 'long')}
                </th>
                <td className={cn(td, 'text-right font-semibold')}>
                  <MoneyText amount={data.netWorth.end.net} {...money} />
                </td>
              </tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs text-ink-muted">
            Accounts plus estimated assets, minus what’s owed, at each date’s ECB rate.
            {data.netWorth.missingRates > 0 &&
              ` ${data.netWorth.missingRates} item(s) without a rate are left out.`}
          </p>
        </Section>

        {data.months && (
          <Section id="report-months" title="Month by month">
            <table className="w-full">
              <thead>
                <tr className="border-b border-line-strong text-left">
                  <th scope="col" className={th}>
                    Month
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    Income
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    Spending
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    Left over
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    Saved
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.months.map((m) => (
                  <tr key={m.month} className="border-b border-line">
                    <th scope="row" className={cn(td, 'text-left font-normal text-ink')}>
                      {formatMonth(m.month, fmt.dateLocale, 'short')}
                    </th>
                    <td className={cn(td, 'text-right')}>
                      <MoneyText amount={m.income} {...money} />
                    </td>
                    <td className={cn(td, 'text-right')}>
                      <MoneyText amount={m.expenses} {...money} />
                    </td>
                    <td className={cn(td, 'text-right')}>
                      <MoneyText
                        amount={m.net}
                        {...money}
                        tone={signOf(m.net) < 0 ? 'negative' : 'plain'}
                      />
                    </td>
                    <td className={cn(td, 'figures text-right text-ink-muted')}>
                      {pct(m.savingsRate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        )}

        {(
          [
            ['report-income', 'Income by category', data.income, s.income],
            ['report-spending', 'Spending by category', data.expenses, s.expenses],
          ] as const
        ).map(([id, heading, rows, total]) => (
          <Section key={id} id={id} title={heading}>
            {rows.length === 0 ? (
              <p className="border-t border-line-strong py-3 text-ink-muted">Nothing recorded.</p>
            ) : (
              <table className="w-full">
                <thead>
                  <tr className="border-b border-line-strong text-left">
                    <th scope="col" className={th}>
                      Category
                    </th>
                    <th scope="col" className={cn(th, 'text-right')}>
                      Transactions
                    </th>
                    <th scope="col" className={cn(th, 'text-right')}>
                      Share
                    </th>
                    <th scope="col" className={cn(th, 'text-right')}>
                      Amount
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.categoryId} className="border-b border-line">
                      <th scope="row" className={cn(td, 'text-left font-normal text-ink')}>
                        {r.name}
                      </th>
                      <td className={cn(td, 'figures text-right text-ink-muted')}>{r.count}</td>
                      <td className={cn(td, 'figures text-right text-ink-muted')}>
                        {share(r.share)}
                      </td>
                      <td className={cn(td, 'text-right')}>
                        <MoneyText amount={r.amount} {...money} />
                      </td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <th scope="row" className={cn(td, 'text-left text-ink')}>
                      Total
                    </th>
                    <td className={td} />
                    <td className={td} />
                    <td className={cn(td, 'text-right')}>
                      <MoneyText amount={total} {...money} />
                    </td>
                  </tr>
                </tbody>
              </table>
            )}
          </Section>
        ))}

        <Section id="report-accounts" title="Accounts">
          <table className="w-full">
            <thead>
              <tr className="border-b border-line-strong text-left">
                <th scope="col" className={th}>
                  Account
                </th>
                <th scope="col" className={cn(th, 'text-right')}>
                  Opening
                </th>
                <th scope="col" className={cn(th, 'text-right')}>
                  Closing
                </th>
                <th scope="col" className={cn(th, 'text-right')}>
                  Change
                </th>
              </tr>
            </thead>
            <tbody>
              {data.accounts.map((a) => {
                const m = { currency: a.currency, locale: fmt.locale };
                return (
                  <tr key={a.id} className="border-b border-line">
                    <th scope="row" className={cn(td, 'text-left font-normal')}>
                      <span className="block text-ink">{a.name}</span>
                      <span className="block text-xs text-ink-muted">
                        {ACCOUNT_KIND_LABELS[a.kind]}
                        {a.currency !== data.currency && ` · ${a.currency}`}
                        {a.archived && ' · archived'}
                      </span>
                    </th>
                    <td className={cn(td, 'text-right')}>
                      <MoneyText amount={a.opening} {...m} tone="muted" />
                    </td>
                    <td className={cn(td, 'text-right')}>
                      <MoneyText amount={a.closing} {...m} />
                    </td>
                    <td className={cn(td, 'text-right')}>
                      <MoneyText amount={a.change} {...m} sign="always" tone="muted" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-ink-muted">
            Balances in each account’s own currency; money owed shows as negative.
            {data.partial && ' Closing balances are today’s.'}
          </p>
        </Section>

        {data.budgets.length > 0 && (
          <Section id="report-budgets" title="Budgets">
            <table className="w-full">
              <thead>
                <tr className="border-b border-line-strong text-left">
                  <th scope="col" className={th}>
                    Budget
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    Limit
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    Spent
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    Left
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.budgets.map((b) => (
                  <tr key={b.id} className="border-b border-line">
                    <th scope="row" className={cn(td, 'text-left font-normal')}>
                      <span className="block text-ink">{b.name}</span>
                      <span className="block text-xs text-ink-muted">
                        {formatRange(b.start, b.end, fmt.dateLocale)}
                      </span>
                    </th>
                    <td className={cn(td, 'text-right')}>
                      <MoneyText amount={b.limit} {...money} tone="muted" />
                    </td>
                    <td className={cn(td, 'text-right')}>
                      <MoneyText amount={b.spent} {...money} />
                    </td>
                    <td className={cn(td, 'text-right')}>
                      <MoneyText
                        amount={b.remaining}
                        {...money}
                        tone={signOf(b.remaining) < 0 ? 'negative' : 'plain'}
                      />
                    </td>
                    <td
                      className={cn(
                        td,
                        'text-right',
                        b.status === 'over' ? 'text-negative' : 'text-ink-muted',
                      )}
                    >
                      {STATUS_LABELS[b.status]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        )}

        {data.goals.length > 0 && (
          <Section id="report-goals" title="Savings goals">
            <table className="w-full">
              <thead>
                <tr className="border-b border-line-strong text-left">
                  <th scope="col" className={th}>
                    Goal
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    Set aside this {monthly ? 'month' : 'year'}
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    Set aside now
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    Progress
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.goals.map((g) => {
                  const m = { currency: g.currency, locale: fmt.locale };
                  return (
                    <tr key={g.id} className="border-b border-line">
                      <th scope="row" className={cn(td, 'text-left font-normal')}>
                        <span className="block text-ink">{g.name}</span>
                        <span className="block text-xs text-ink-muted">
                          Target <MoneyText amount={g.targetAmount} {...m} tone="muted" />
                          {g.targetDate && ` by ${formatDate(g.targetDate, fmt.dateLocale)}`}
                        </span>
                      </th>
                      <td className={cn(td, 'text-right')}>
                        <MoneyText amount={g.movedInPeriod} {...m} sign="always" tone="muted" />
                      </td>
                      <td className={cn(td, 'text-right')}>
                        <MoneyText amount={g.allocated} {...m} />
                      </td>
                      <td className={cn(td, 'figures text-right text-ink-muted')}>
                        {share(g.progress)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-ink-muted">
              Money set aside stays in your accounts; it isn’t spending.
            </p>
          </Section>
        )}

        {data.debts.length > 0 && (
          <Section id="report-debts" title="Debts">
            <table className="w-full">
              <thead>
                <tr className="border-b border-line-strong text-left">
                  <th scope="col" className={th}>
                    Debt
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    Paid
                  </th>
                  <th scope="col" className={cn(th, 'text-right max-sm:hidden')}>
                    Interest & fees
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    Principal
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    Owed at end
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.debts.map((d) => {
                  const m = { currency: d.currency, locale: fmt.locale };
                  return (
                    <tr key={d.accountId} className="border-b border-line">
                      <th scope="row" className={cn(td, 'text-left font-normal text-ink')}>
                        {d.name}
                      </th>
                      <td className={cn(td, 'text-right')}>
                        <MoneyText amount={d.paid} {...m} />
                      </td>
                      <td className={cn(td, 'text-right max-sm:hidden')}>
                        <MoneyText amount={d.charges} {...m} tone="muted" />
                      </td>
                      <td className={cn(td, 'text-right')}>
                        <MoneyText amount={d.principal} {...m} />
                      </td>
                      <td className={cn(td, 'text-right font-medium')}>
                        <MoneyText amount={d.outstanding} {...m} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Section>
        )}

        <Section id="report-largest" title="Largest expenses">
          {data.largestExpenses.length === 0 ? (
            <p className="border-t border-line-strong py-3 text-ink-muted">No spending recorded.</p>
          ) : (
            <table className="w-full">
              <thead>
                <tr className="border-b border-line-strong text-left">
                  <th scope="col" className={th}>
                    Date
                  </th>
                  <th scope="col" className={th}>
                    Description
                  </th>
                  <th scope="col" className={cn(th, 'text-right')}>
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.largestExpenses.map((e) => (
                  <tr key={e.id} className="border-b border-line">
                    <td className={cn(td, 'whitespace-nowrap text-ink-muted')}>
                      {formatDate(e.date, fmt.dateLocale)}
                    </td>
                    <td className={td}>
                      <span className="block text-ink">{e.description || e.category}</span>
                      <span className="block text-xs text-ink-muted">
                        {[e.category, e.account].filter(Boolean).join(' · ')}
                      </span>
                    </td>
                    <td className={cn(td, 'text-right')}>
                      <MoneyText amount={e.amount} currency={e.currency} locale={fmt.locale} />
                      {e.currency !== data.currency && e.baseAmount && (
                        <span className="block text-xs text-ink-muted">
                          ≈ <MoneyText amount={e.baseAmount} {...money} tone="muted" />
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>

        <footer className="mt-10 border-t border-line-strong pt-3 text-xs text-ink-muted">
          Transfers between your accounts are never income or spending. Amounts in other currencies
          use the ECB reference rate recorded with each transaction. Estimated assets in net worth
          are your own valuations.
        </footer>
      </div>
    </article>
  );
}
