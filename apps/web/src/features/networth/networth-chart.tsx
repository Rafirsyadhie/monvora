import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { CurrencyCode, NetWorthPointDto } from '@monvora/shared';
import { clampLabelX, LABEL_CHAR_PX, niceTicks, visibleLabels } from '@/components/charts/scale';
import { useWidth } from '@/components/charts/use-width';
import { MoneyText } from '@/components/money/money-text';
import { formatDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';

const HEIGHT = 208;
const MARGIN = { top: 12, right: 14, bottom: 26, left: 8 };
const dayNumber = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;

/**
 * Net worth over time: one line, time-proportional, with a crosshair that
 * snaps to the nearest month end (pointer or arrow keys). Display only: the
 * exact figures are in the readout and the table view.
 */
export function NetWorthChart({
  points,
  today,
  currency,
  locale,
  dateLocale,
}: {
  points: NetWorthPointDto[];
  today: string;
  currency: CurrencyCode;
  locale: string;
  dateLocale: string;
}) {
  const [boxRef, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const fillId = useId();

  const values = points.map((p) => Number(p.net));
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const lo = ticks[0]!;
  const hi = ticks.at(-1)!;
  const tickLabel = (t: number) => formatMoney(String(t), currency, { locale, compact: true }).text;
  const axisWidth = Math.max(...ticks.map((t) => tickLabel(t).length)) * LABEL_CHAR_PX + 10;

  const left = MARGIN.left + axisWidth;
  const plotW = Math.max(0, width - left - MARGIN.right);
  const plotH = HEIGHT - MARGIN.top - MARGIN.bottom;
  const first = dayNumber(points[0]!.date);
  const span = Math.max(1, dayNumber(points.at(-1)!.date) - first);
  const x = (i: number) => left + ((dayNumber(points[i]!.date) - first) / span) * plotW;
  const y = (v: number) => MARGIN.top + (1 - (v - lo) / (hi - lo)) * plotH;

  const label = (i: number) =>
    points[i]!.date === today
      ? 'Today'
      : formatDate(points[i]!.date, dateLocale, 'month').split(' ')[0]!.slice(0, 3);
  const shown = visibleLabels(
    points.map((_, i) => label(i)),
    x,
    width,
  );

  const nearest = (clientX: number) => {
    const box = boxRef.current!.getBoundingClientRect();
    const px = clientX - box.left;
    let best = 0;
    for (let i = 1; i < points.length; i += 1) {
      if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    }
    return best;
  };
  const onPointer = (event: PointerEvent) => setActive(nearest(event.clientX));
  const onKey = (event: KeyboardEvent) => {
    const last = points.length - 1;
    const current = active ?? last;
    const next =
      event.key === 'ArrowLeft'
        ? Math.max(0, current - 1)
        : event.key === 'ArrowRight'
          ? Math.min(last, current + 1)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    setActive(next);
  };

  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(Number(p.net))}`).join('');
  // The area under the line, down to the plot's floor (or zero when it's inside).
  const floor = y(lo < 0 && hi > 0 ? 0 : lo);
  const area = `${path}L${x(points.length - 1)},${floor}L${x(0)},${floor}Z`;
  const point = active === null ? null : points[active]!;
  const zeroInside = lo < 0 && hi > 0;
  const money = { currency, locale };

  return (
    <div
      ref={boxRef}
      role="group"
      aria-roledescription="chart"
      aria-label={`Net worth, ${formatDate(points[0]!.date, dateLocale, 'month')} to today. Use the arrow keys to read each month.`}
      tabIndex={0}
      onKeyDown={onKey}
      onFocus={() => setActive((a) => a ?? points.length - 1)}
      onBlur={() => setActive(null)}
      className="relative rounded-control outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
      style={{ height: HEIGHT }}
    >
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          className="block touch-pan-y select-none overflow-visible"
          onPointerMove={onPointer}
          onPointerDown={onPointer}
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
                className={t === 0 && zeroInside ? 'stroke-line-strong' : 'stroke-line'}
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
          {points.map((_, i) =>
            shown.has(i) ? (
              <text
                key={i}
                x={clampLabelX(x(i), label(i), width)}
                y={HEIGHT - 6}
                textAnchor="middle"
                className="fill-ink-muted text-[11px]"
              >
                {label(i)}
              </text>
            ) : null,
          )}
          {active !== null && (
            <line
              x1={x(active)}
              x2={x(active)}
              y1={MARGIN.top}
              y2={MARGIN.top + plotH}
              className="stroke-ink-subtle"
              strokeWidth={1}
              shapeRendering="crispEdges"
            />
          )}
          <defs>
            <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" className="[stop-color:var(--brand)]" stopOpacity={0.16} />
              <stop offset="100%" className="[stop-color:var(--brand)]" stopOpacity={0} />
            </linearGradient>
          </defs>
          <path d={area} fill={`url(#${CSS.escape(fillId)})`} className="animate-fade-in" />
          <path
            d={path}
            pathLength={1}
            fill="none"
            className="line-draw stroke-brand"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {[
            points.length - 1,
            ...(active !== null && active !== points.length - 1 ? [active] : []),
          ].map((i) => (
            <circle
              key={i}
              cx={x(i)}
              cy={y(values[i]!)}
              r={4}
              className="fill-brand stroke-surface"
              strokeWidth={2}
            />
          ))}
        </svg>
      )}
      {point && active !== null && (
        <div
          role="status"
          className="pointer-events-none absolute top-0 z-10 w-max min-w-40 rounded-control border border-line bg-surface px-3 py-2 text-xs shadow-overlay"
          style={
            x(active) > width / 2 ? { right: width - x(active) + 10 } : { left: x(active) + 10 }
          }
        >
          <div className="text-ink-muted">
            {point.date === today ? 'Today' : formatDate(point.date, dateLocale)}
          </div>
          <div className="mt-0.5 text-sm font-semibold text-ink">
            <MoneyText
              amount={point.net}
              {...money}
              tone={point.net.startsWith('-') ? 'negative' : 'plain'}
            />
          </div>
          <div className="mt-1 flex justify-between gap-4 text-ink-muted">
            <span>Owned</span>
            <MoneyText amount={point.assets} {...money} tone="muted" />
          </div>
          <div className="flex justify-between gap-4 text-ink-muted">
            <span>Owed</span>
            <MoneyText amount={point.liabilities} {...money} tone="muted" />
          </div>
          {point.missingRates > 0 && (
            <div className="mt-1 text-ink-muted">
              {point.missingRates} without an exchange rate, left out
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** The same history as a table: every value readable without hovering. */
export function NetWorthTable({
  points,
  today,
  currency,
  locale,
  dateLocale,
}: {
  points: NetWorthPointDto[];
  today: string;
  currency: CurrencyCode;
  locale: string;
  dateLocale: string;
}) {
  const money = { currency, locale };
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[13px]">
        <caption className="sr-only">Net worth at each month end</caption>
        <thead>
          <tr className="border-b border-line-strong text-left text-xs text-ink-muted">
            <th scope="col" className="py-2 pr-3 font-medium">
              Date
            </th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">
              Owned
            </th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">
              Owed
            </th>
            <th scope="col" className="py-2 text-right font-medium">
              Net worth
            </th>
          </tr>
        </thead>
        <tbody>
          {[...points].reverse().map((p) => (
            <tr key={p.date} className="border-b border-line">
              <th
                scope="row"
                className="whitespace-nowrap py-2 pr-3 text-left font-normal text-ink"
              >
                {p.date === today ? 'Today' : formatDate(p.date, dateLocale)}
              </th>
              <td className="py-2 pr-3 text-right">
                <MoneyText amount={p.assets} {...money} />
              </td>
              <td className="py-2 pr-3 text-right">
                <MoneyText amount={p.liabilities} {...money} />
              </td>
              <td className="py-2 text-right font-medium">
                <MoneyText
                  amount={p.net}
                  {...money}
                  tone={p.net.startsWith('-') ? 'negative' : 'plain'}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
