import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { CurrencyCode } from '@monvora/shared';
import { MoneyText } from '@/components/money/money-text';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/money';
import { clampLabelX, LABEL_CHAR_PX, niceTicks } from './scale';
import { useWidth } from './use-width';

const MARGIN = { top: 12, right: 10, bottom: 24, left: 4 };

export interface PaceSeries {
  /** Running totals, one per day (exact decimal strings; numbers only for pixels). */
  values: string[];
  label: string;
  /** Date of each day, for the readout ("12 Nov"). */
  dateOf: (day: number) => string;
}

/**
 * Two running totals by day number: this period (a solid line in the spending
 * color, ending in today's dot) against the one before (dashed, neutral).
 * Hover or the arrow keys read out both on any day; the page states the
 * headline in words beside it.
 */
export function PaceChart({
  label,
  days,
  current,
  previous,
  dayLabel,
  currency,
  locale,
  height = 200,
}: {
  /** Accessible name, e.g. "Spending this month against last month, by day". */
  label: string;
  /** Days in the current period: the x axis. */
  days: number;
  current: PaceSeries;
  previous: PaceSeries;
  /** Axis label for a day number (0-based), e.g. "1 Nov". */
  dayLabel: (day: number) => string;
  currency: CurrencyCode;
  locale: string;
  height?: number;
}) {
  const [boxRef, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  // Compared by day number over this period's length (last month's 31st has
  // no counterpart in a 30-day month).
  const n = Math.max(days, 2);
  previous = { ...previous, values: previous.values.slice(0, days) };
  const last = current.values.length - 1;

  const numbers = [...current.values, ...previous.values].map(Number);
  const ticks = niceTicks(0, Math.max(0, ...numbers));
  const hi = ticks.at(-1)! || 1;
  const tickLabel = (t: number) => formatMoney(String(t), currency, { locale, compact: true }).text;
  const left =
    MARGIN.left + Math.max(...ticks.map((t) => tickLabel(t).length)) * LABEL_CHAR_PX + 10;
  const plotW = Math.max(0, width - left - MARGIN.right);
  const plotH = height - MARGIN.top - MARGIN.bottom;
  const x = (i: number) => left + (i / (n - 1)) * plotW;
  const y = (v: number) => MARGIN.top + (1 - v / hi) * plotH;
  const path = (values: string[]) =>
    values
      .map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(Number(v)).toFixed(1)}`)
      .join('');

  // First, middle and last day on the axis (fewer on narrow screens).
  const axis = width < 360 ? [0, n - 1] : [0, Math.round((n - 1) / 2), n - 1];

  const pick = (event: PointerEvent) => {
    const box = boxRef.current!.getBoundingClientRect();
    const i = Math.round(((event.clientX - box.left - left) / plotW) * (n - 1));
    setActive(i >= 0 && i < n ? i : null);
  };
  const home = Math.max(0, last);
  const onKey = (event: KeyboardEvent) => {
    const at = active ?? home;
    const next =
      event.key === 'ArrowLeft'
        ? Math.max(0, at - 1)
        : event.key === 'ArrowRight'
          ? Math.min(n - 1, at + 1)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? n - 1
              : null;
    if (next === null) return;
    event.preventDefault();
    setActive(next);
  };

  const readout = (series: PaceSeries, i: number) =>
    i < series.values.length ? series.values[i]! : null;

  return (
    <div>
      <ul
        className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted"
        aria-label="Legend"
      >
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="h-0.5 w-4 rounded-full bg-chart-expense" />
          {current.label}
        </li>
        <li className="flex items-center gap-1.5">
          <svg aria-hidden width="16" height="2" className="overflow-visible">
            <line
              x1="0"
              x2="16"
              y1="1"
              y2="1"
              className="stroke-chart-previous"
              strokeWidth={2}
              strokeDasharray="4 3"
            />
          </svg>
          {previous.label}
        </li>
      </ul>
      <div
        ref={boxRef}
        role="group"
        aria-roledescription="chart"
        aria-label={`${label}. Use the arrow keys to read each day.`}
        tabIndex={0}
        onKeyDown={onKey}
        onFocus={() => setActive((a) => a ?? home)}
        onBlur={() => setActive(null)}
        className="relative rounded-control outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
        style={{ height }}
      >
        {width > 0 && (
          <svg
            width={width}
            height={height}
            className="block touch-pan-y select-none"
            onPointerMove={pick}
            onPointerDown={pick}
            onPointerLeave={() => setActive(null)}
            aria-hidden
          >
            {ticks.map((t) => (
              <g key={t}>
                <line
                  x1={left}
                  x2={left + plotW}
                  y1={y(t)}
                  y2={y(t)}
                  className={t === 0 ? 'stroke-line-strong' : 'stroke-line'}
                  strokeWidth={1}
                  shapeRendering="crispEdges"
                />
                <text
                  x={left - 8}
                  y={y(t)}
                  dy="0.32em"
                  textAnchor="end"
                  className="fill-ink-muted text-[11px] tabular-nums"
                >
                  {tickLabel(t)}
                </text>
              </g>
            ))}
            {axis.map((i) => (
              <text
                key={i}
                x={clampLabelX(x(i), dayLabel(i), width)}
                y={height - 6}
                textAnchor="middle"
                className="fill-ink-muted text-[11px]"
              >
                {dayLabel(i)}
              </text>
            ))}
            {active !== null && (
              <line
                x1={x(active)}
                x2={x(active)}
                y1={MARGIN.top}
                y2={MARGIN.top + plotH}
                className="stroke-line-strong"
                strokeWidth={1}
                shapeRendering="crispEdges"
              />
            )}
            <path
              d={path(previous.values)}
              fill="none"
              className="stroke-chart-previous"
              strokeWidth={2}
              strokeDasharray="4 3"
              strokeLinejoin="round"
            />
            {current.values.length > 0 && (
              <path
                d={path(current.values)}
                pathLength={1}
                fill="none"
                className="line-draw stroke-chart-expense"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}
            {active !== null && readout(previous, active) !== null && (
              <circle
                cx={x(active)}
                cy={y(Number(previous.values[active]))}
                r={4}
                className="fill-chart-previous stroke-surface"
                strokeWidth={2}
              />
            )}
            {last >= 0 && (
              <circle
                cx={x(active !== null && active <= last ? active : last)}
                cy={y(Number(current.values[active !== null && active <= last ? active : last]))}
                r={4.5}
                className="fill-chart-expense stroke-surface"
                strokeWidth={2}
              />
            )}
          </svg>
        )}
        {active !== null && (
          <div
            role="status"
            className="pointer-events-none absolute top-0 z-10 w-max min-w-48 rounded-control border border-line bg-surface px-3 py-2 text-xs shadow-overlay"
            style={
              x(active) > width / 2 ? { right: width - x(active) + 10 } : { left: x(active) + 10 }
            }
          >
            <div className="mb-1 text-ink-muted">Day {active + 1}</div>
            {[
              { series: current, swatch: 'bg-chart-expense' },
              { series: previous, swatch: 'bg-chart-previous' },
            ].map(({ series, swatch }) => {
              const value = readout(series, active);
              return (
                <div key={series.label} className="flex items-center justify-between gap-4">
                  <span className="flex items-center gap-1.5 text-ink-muted">
                    <span aria-hidden className={cn('h-0.5 w-3 rounded-full', swatch)} />
                    {series.label}
                    {value !== null && <span>· {series.dateOf(active)}</span>}
                  </span>
                  {value === null ? (
                    <span className="text-ink-muted">–</span>
                  ) : (
                    <MoneyText
                      amount={value}
                      currency={currency}
                      locale={locale}
                      className="text-[13px] font-semibold"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
