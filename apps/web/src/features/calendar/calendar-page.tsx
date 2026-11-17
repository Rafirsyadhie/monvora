import { useEffect, useRef, type KeyboardEvent } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Repeat,
  RotateCw,
  Target,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { addDays, type CalendarDay, type CalendarDto, type CalendarEvent } from '@monvora/shared';
import { MoneyText } from '@/components/money/money-text';
import { Button } from '@/components/ui/button';
import { InlineAlert, Skeleton, Tag } from '@/components/ui/feedback';
import { cn } from '@/lib/cn';
import { formatDate, formatMonth } from '@/lib/dates';
import { formatMoney, signOf } from '@/lib/money';
import { useFormat } from '../me/api';
import { Page } from '../shell/app-shell';
import { useCalendar } from './api';

interface Look {
  icon: LucideIcon;
  label: string;
  /** Icon colour; the label always says what it is. */
  tone: string;
}

/** How each kind of entry is marked: an icon and words, never colour alone. */
function lookOf(e: CalendarEvent): Look {
  if (e.kind === 'transaction') {
    if (e.type === 'income') return { icon: ArrowDownLeft, label: 'Income', tone: 'text-positive' };
    if (e.type === 'expense')
      return { icon: ArrowUpRight, label: 'Spending', tone: 'text-ink-muted' };
    return { icon: ArrowLeftRight, label: 'Transfer', tone: 'text-ink-subtle' };
  }
  if (e.kind === 'recurring') {
    if (e.status === 'pending')
      return { icon: Clock, label: 'Needs confirmation', tone: 'text-warning' };
    if (e.status === 'failed')
      return { icon: TriangleAlert, label: 'Not recorded', tone: 'text-negative' };
    return { icon: Repeat, label: 'Scheduled', tone: 'text-brand' };
  }
  if (e.kind === 'debt_due') return { icon: CreditCard, label: 'Debt due', tone: 'text-brand' };
  return { icon: Target, label: 'Goal target date', tone: 'text-brand' };
}

const LEGEND: Look[] = [
  { icon: ArrowDownLeft, label: 'Income', tone: 'text-positive' },
  { icon: ArrowUpRight, label: 'Spending', tone: 'text-ink-muted' },
  { icon: ArrowLeftRight, label: 'Transfer', tone: 'text-ink-subtle' },
  { icon: Repeat, label: 'Scheduled', tone: 'text-brand' },
  { icon: Clock, label: 'Needs confirmation', tone: 'text-warning' },
  { icon: CreditCard, label: 'Debt due', tone: 'text-brand' },
  { icon: Target, label: 'Goal target date', tone: 'text-brand' },
];

const isMonth = (v: string | null) => (v && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : undefined);
const shiftMonth = (month: string, by: number) => {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

export function CalendarPage() {
  const [params, setParams] = useSearchParams();
  const month = isMonth(params.get('month'));
  const calendar = useCalendar(month);
  const data = calendar.data;

  const go = (next: { month?: string; day?: string | null }) => {
    const p = new URLSearchParams(params);
    if (next.month !== undefined) p.set('month', next.month);
    if (next.day === null) p.delete('day');
    else if (next.day) p.set('day', next.day);
    setParams(p, { replace: true });
  };

  return (
    <Page
      wide
      title="Calendar"
      description="What happened, what’s scheduled and what’s due, day by day."
    >
      {calendar.isPending && (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading calendar">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-96 w-full" />
        </div>
      )}
      {calendar.isError && (
        <InlineAlert
          tone="danger"
          title="Couldn’t load the calendar"
          action={
            <Button size="sm" variant="secondary" onPress={() => void calendar.refetch()}>
              <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
              Retry
            </Button>
          }
        >
          {calendar.error.message}
        </InlineAlert>
      )}
      {data && <CalendarView data={data} selected={params.get('day')} go={go} />}
    </Page>
  );
}

function CalendarView({
  data,
  selected,
  go,
}: {
  data: CalendarDto;
  selected: string | null;
  go: (next: { month?: string; day?: string | null }) => void;
}) {
  const fmt = useFormat();
  const inMonth = (d: string | null) => (d && d >= data.from && d <= data.to ? d : null);
  const today = inMonth(data.today);
  const day = inMonth(selected) ?? today ?? data.from;
  const current = data.days.find((d) => d.date === day)!;
  const money = { currency: data.currency, locale: fmt.locale };
  const isCurrentMonth = data.month === data.today.slice(0, 7);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            aria-label="Previous month"
            onPress={() => go({ month: shiftMonth(data.month, -1), day: null })}
          >
            <ChevronLeft aria-hidden className="size-4" />
          </Button>
          <h2
            className="min-w-40 text-center text-lg font-semibold tracking-tight text-ink"
            aria-live="polite"
          >
            {formatMonth(data.month, fmt.dateLocale)}
          </h2>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Next month"
            onPress={() => go({ month: shiftMonth(data.month, 1), day: null })}
          >
            <ChevronRight aria-hidden className="size-4" />
          </Button>
          {!isCurrentMonth && (
            <Button
              variant="secondary"
              size="sm"
              className="ml-2"
              onPress={() => go({ month: data.today.slice(0, 7), day: data.today })}
            >
              Today
            </Button>
          )}
        </div>
        <dl className="flex gap-5 text-[13px]">
          <div className="flex items-baseline gap-1.5">
            <dt className="text-ink-muted">In</dt>
            <dd>
              <MoneyText amount={data.totals.income} {...money} tone="positive" sign="always" />
            </dd>
          </div>
          <div className="flex items-baseline gap-1.5">
            <dt className="text-ink-muted">Out</dt>
            <dd>
              <MoneyText amount={`-${data.totals.expenses}`} {...money} />
            </dd>
          </div>
        </dl>
      </div>

      <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-ink-muted" aria-label="Legend">
        {LEGEND.map((l) => (
          <li key={l.label} className="flex items-center gap-1.5">
            <l.icon aria-hidden className={cn('size-3.5', l.tone)} strokeWidth={2} />
            {l.label}
          </li>
        ))}
      </ul>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <MonthGrid data={data} day={day} onSelect={(d) => go({ day: d })} />
        <div className="flex flex-col gap-8">
          <DayPanel data={data} day={current} />
          <Upcoming data={data} />
        </div>
      </div>
    </div>
  );
}

function MonthGrid({
  data,
  day,
  onSelect,
}: {
  data: CalendarDto;
  day: string;
  onSelect: (day: string) => void;
}) {
  const fmt = useFormat();
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const focusNext = useRef(false);
  useEffect(() => {
    if (focusNext.current) buttons.current.get(day)?.focus();
    focusNext.current = false;
  }, [day]);

  const weekday = (offset: number) =>
    new Intl.DateTimeFormat(fmt.dateLocale, { weekday: 'short', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2026, 10, 1 + ((offset + 7) % 7))), // 1 Nov 2026 is a Sunday
    );
  const firstDow = new Date(`${data.from}T00:00:00Z`).getUTCDay();
  const lead = (firstDow - data.weekStartsOn + 7) % 7;
  const cells: (CalendarDay | null)[] = [...Array(lead).fill(null), ...data.days];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));

  const onKey = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = addDays(day, step);
    if (next < data.from || next > data.to) return;
    focusNext.current = true;
    onSelect(next);
  };

  return (
    <table
      className="w-full table-fixed self-start border-collapse"
      aria-label={`${formatMonth(data.month, fmt.dateLocale)} calendar`}
      onKeyDown={onKey}
    >
      <thead>
        <tr>
          {Array.from({ length: 7 }, (_, i) => (
            <th key={i} scope="col" className="pb-2 text-left text-xs font-medium text-ink-muted">
              {weekday(data.weekStartsOn + i)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {weeks.map((week, w) => (
          <tr key={w}>
            {week.map((cell, i) =>
              cell ? (
                <td key={cell.date} className="border-t border-line p-0 align-top">
                  <DayCell
                    cell={cell}
                    data={data}
                    selected={cell.date === day}
                    refCallback={(el) => {
                      if (el) buttons.current.set(cell.date, el);
                      else buttons.current.delete(cell.date);
                    }}
                    onPress={() => onSelect(cell.date)}
                  />
                </td>
              ) : (
                <td key={`blank-${w}-${i}`} className="border-t border-line" aria-hidden />
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function DayCell({
  cell,
  data,
  selected,
  refCallback,
  onPress,
}: {
  cell: CalendarDay;
  data: CalendarDto;
  selected: boolean;
  refCallback: (el: HTMLButtonElement | null) => void;
  onPress: () => void;
}) {
  const fmt = useFormat();
  const isToday = cell.date === data.today;
  const compact = (amount: string) =>
    formatMoney(amount, data.currency, { locale: fmt.locale, compact: true }).text;
  const planned = cell.events.filter((e) => e.kind !== 'transaction');
  const recorded = cell.events.length - planned.length;
  const label = [
    formatDate(cell.date, fmt.dateLocale, 'long'),
    isToday ? 'today' : null,
    signOf(cell.income) > 0 ? `income ${compact(cell.income)}` : null,
    signOf(cell.expenses) > 0 ? `spending ${compact(cell.expenses)}` : null,
    recorded ? `${recorded} ${recorded === 1 ? 'transaction' : 'transactions'}` : null,
    ...planned.map((e) => `${lookOf(e).label}: ${e.title}`),
  ]
    .filter(Boolean)
    .join(', ');
  const markers = [...planned, ...cell.events.filter((e) => e.kind === 'transaction')];
  return (
    <button
      ref={refCallback}
      type="button"
      tabIndex={selected ? 0 : -1}
      aria-label={label}
      data-calendar-day=""
      aria-pressed={selected}
      onClick={onPress}
      className={cn(
        'flex h-full min-h-16 w-full flex-col gap-1 px-1.5 py-1.5 text-left outline-none transition-colors duration-150 sm:min-h-24',
        'hover:bg-sunken focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand',
        selected && 'bg-brand-soft hover:bg-brand-soft',
      )}
    >
      <span
        className={cn(
          'figures flex size-6 items-center justify-center rounded-full text-xs',
          isToday ? 'bg-brand font-semibold text-brand-ink' : 'text-ink',
        )}
      >
        {Number(cell.date.slice(8))}
      </span>
      {/* The label already says all of this; only the day number is the visible label. */}
      <span className="hidden flex-col text-[11px] leading-tight sm:flex" aria-hidden>
        {signOf(cell.income) > 0 && (
          <span className="figures truncate text-positive">+{compact(cell.income)}</span>
        )}
        {signOf(cell.expenses) > 0 && (
          <span className="figures truncate text-ink-muted">−{compact(cell.expenses)}</span>
        )}
      </span>
      {markers.length > 0 && (
        <span className="mt-auto flex flex-wrap items-center gap-0.5" aria-hidden>
          {markers.slice(0, 4).map((e) => {
            const look = lookOf(e);
            return <look.icon key={e.id} className={cn('size-3', look.tone)} strokeWidth={2.25} />;
          })}
          {markers.length > 4 && (
            <span className="text-[10px] text-ink-muted">+{markers.length - 4}</span>
          )}
        </span>
      )}
    </button>
  );
}

function EventRow({
  event,
  currency,
}: {
  event: CalendarEvent;
  currency: CalendarDto['currency'];
}) {
  const fmt = useFormat();
  const look = lookOf(event);
  const signed =
    event.type === 'income'
      ? event.amount
      : event.type === 'expense' && event.amount
        ? `-${event.amount}`
        : event.amount;
  return (
    <li className="border-b border-line">
      <Link
        to={event.href}
        className="-mx-2 flex items-start gap-2.5 rounded-control px-2 py-2.5 outline-none transition-colors duration-150 hover:bg-sunken focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
      >
        <look.icon
          aria-hidden
          className={cn('mt-0.5 size-4 shrink-0', look.tone)}
          strokeWidth={2}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-ink">{event.title}</span>
          <span className="block text-xs text-ink-muted">
            {look.label}
            {event.detail && ` · ${event.detail}`}
          </span>
        </span>
        {signed && (
          <MoneyText
            amount={signed}
            currency={event.currency ?? currency}
            locale={fmt.locale}
            sign={event.type === 'income' ? 'always' : 'auto'}
            tone={event.type === 'income' && event.kind === 'transaction' ? 'positive' : 'plain'}
            className="shrink-0 text-[13px] font-medium"
          />
        )}
      </Link>
    </li>
  );
}

function DayPanel({ data, day }: { data: CalendarDto; day: CalendarDay }) {
  const fmt = useFormat();
  const planned = day.events.filter((e) => e.kind !== 'transaction');
  const recorded = day.events.filter((e) => e.kind === 'transaction');
  return (
    <section aria-labelledby="calendar-day">
      <h2
        id="calendar-day"
        className="mb-2 flex items-center gap-2 text-base font-semibold text-ink"
      >
        {formatDate(day.date, fmt.dateLocale, 'long')}
        {day.date === data.today && <Tag>Today</Tag>}
      </h2>
      {day.events.length === 0 ? (
        <p className="border-t border-line-strong py-4 text-ink-muted">Nothing on this day.</p>
      ) : (
        <ul className="border-t border-line-strong" aria-label="This day">
          {planned.map((e) => (
            <EventRow key={e.id} event={e} currency={data.currency} />
          ))}
          {recorded.map((e) => (
            <EventRow key={e.id} event={e} currency={data.currency} />
          ))}
        </ul>
      )}
    </section>
  );
}

function groupByDate(events: CalendarEvent[]): [string, CalendarEvent[]][] {
  const groups = new Map<string, CalendarEvent[]>();
  for (const e of events) groups.set(e.date, [...(groups.get(e.date) ?? []), e]);
  return [...groups.entries()];
}

function Upcoming({ data }: { data: CalendarDto }) {
  const fmt = useFormat();
  return (
    <section aria-labelledby="calendar-upcoming">
      <h2 id="calendar-upcoming" className="mb-2 text-base font-semibold text-ink">
        Coming up
      </h2>
      {data.upcoming.length === 0 ? (
        <p className="border-t border-line-strong py-4 text-ink-muted">
          Nothing scheduled or due in the next 30 days.
        </p>
      ) : (
        <div className="border-t border-line-strong">
          {groupByDate(data.upcoming).map(([date, events]) => (
            <div key={date}>
              <h3 className="pt-3 text-xs font-medium text-ink-muted">
                {date < data.today
                  ? `${formatDate(date, fmt.dateLocale, 'day')} · overdue`
                  : date === data.today
                    ? 'Today'
                    : formatDate(date, fmt.dateLocale, 'day')}
              </h3>
              <ul aria-label={`Coming up on ${formatDate(date, fmt.dateLocale, 'long')}`}>
                {events.map((e) => (
                  <EventRow key={e.id} event={e} currency={data.currency} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
