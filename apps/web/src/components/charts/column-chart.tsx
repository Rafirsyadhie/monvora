import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { CurrencyCode } from '@monvora/shared';
import { MoneyText } from '@/components/money/money-text';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/money';
import { clampLabelX, LABEL_CHAR_PX, niceTicks, visibleLabels } from './scale';
import { useWidth } from './use-width';

export interface ColumnSeries {
  key: string;
  label: string;
  /** Fill class for the bars, e.g. `fill-chart-income`. */
  fill: string;
  /** Background class for the legend and readout keys, e.g. `bg-chart-income`. */
  swatch: string;
  /** Exact decimal strings, one per column. Numbers are used only for pixels. */
  values: string[];
}

const MARGIN = { top: 10, right: 6, bottom: 24, left: 4 };
const GAP = 2; // surface gap between neighbouring bars
const MAX_BAR = 24;

/** A bar from the baseline to `yv`, rounded only at its data end. */
function barPath(x: number, w: number, y0: number, yv: number) {
  const h = Math.abs(yv - y0);
  if (h < 0.5) return '';
  const r = Math.min(4, w / 2, h);
  const up = yv < y0;
  const yEdge = up ? yv + r : yv - r;
  return `M${x},${y0}L${x},${yEdge}Q${x},${yv} ${x + r},${yv}L${x + w - r},${yv}Q${x + w},${yv} ${x + w},${yEdge}L${x + w},${y0}Z`;
}

/**
 * Grouped columns over months (or any ordered categories), from a zero
 * baseline. Hovering or arrow keys select a column and the readout lists every
 * series; the page provides the same numbers as a table.
 */
export function ColumnChart({
  label,
  columns,
  titles,
  series,
  currency,
  locale,
  height = 220,
}: {
  /** Accessible name, e.g. "Income and expenses, last 12 months". */
  label: string;
  /** Short axis labels ("Nov"). */
  columns: string[];
  /** Readout headings ("November 2026, so far"). */
  titles: string[];
  series: ColumnSeries[];
  currency: CurrencyCode;
  locale: string;
  height?: number;
}) {
  const [boxRef, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const n = columns.length;

  const numbers = series.flatMap((s) => s.values.map(Number));
  const ticks = niceTicks(Math.min(0, ...numbers), Math.max(0, ...numbers));
  const lo = ticks[0]!;
  const hi = ticks.at(-1)!;
  const tickLabel = (t: number) => formatMoney(String(t), currency, { locale, compact: true }).text;
  const left =
    MARGIN.left + Math.max(...ticks.map((t) => tickLabel(t).length)) * LABEL_CHAR_PX + 10;
  const plotW = Math.max(0, width - left - MARGIN.right);
  const plotH = height - MARGIN.top - MARGIN.bottom;
  const y = (v: number) => MARGIN.top + (1 - (v - lo) / (hi - lo)) * plotH;
  const y0 = y(0);
  const band = n === 0 ? 0 : plotW / n;
  const k = series.length;
  const barW = Math.max(2, Math.min(MAX_BAR, (band * 0.72 - GAP * (k - 1)) / k));
  const groupW = barW * k + GAP * (k - 1);
  const centre = (i: number) => left + band * i + band / 2;
  const shown = visibleLabels(columns, centre, width, 8);

  const pick = (event: PointerEvent) => {
    const box = boxRef.current!.getBoundingClientRect();
    const i = Math.floor((event.clientX - box.left - left) / band);
    setActive(i >= 0 && i < n ? i : null);
  };
  const onKey = (event: KeyboardEvent) => {
    const current = active ?? n - 1;
    const next =
      event.key === 'ArrowLeft'
        ? Math.max(0, current - 1)
        : event.key === 'ArrowRight'
          ? Math.min(n - 1, current + 1)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? n - 1
              : null;
    if (next === null) return;
    event.preventDefault();
    setActive(next);
  };

  return (
    <div>
      {k > 1 && (
        <ul
          className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted"
          aria-label="Legend"
        >
          {series.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span aria-hidden className={cn('size-2.5 rounded-[2px]', s.swatch)} />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <div
        ref={boxRef}
        role="group"
        aria-roledescription="chart"
        aria-label={`${label}. Use the arrow keys to read each column.`}
        tabIndex={0}
        onKeyDown={onKey}
        onFocus={() => setActive((a) => a ?? n - 1)}
        onBlur={() => setActive(null)}
        className="relative rounded-control outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
        style={{ height }}
      >
        {width > 0 && n > 0 && (
          <svg
            width={width}
            height={height}
            className="block touch-pan-y select-none"
            onPointerMove={pick}
            onPointerDown={pick}
            onPointerLeave={() => setActive(null)}
            aria-hidden
          >
            {active !== null && (
              <rect
                x={left + band * active}
                y={MARGIN.top}
                width={band}
                height={plotH}
                className="fill-sunken"
              />
            )}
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
            {columns.map((c, i) => (
              <g key={c + i}>
                {series.map((s, j) => {
                  const x = centre(i) - groupW / 2 + j * (barW + GAP);
                  return (
                    <path
                      key={s.key}
                      d={barPath(x, barW, y0, y(Number(s.values[i])))}
                      className={cn(s.fill, Number(s.values[i]) < 0 ? 'mark-drop' : 'mark-rise')}
                    />
                  );
                })}
                {shown.has(i) && (
                  <text
                    x={clampLabelX(centre(i), c, width)}
                    y={height - 6}
                    textAnchor="middle"
                    className={cn('text-[11px]', active === i ? 'fill-ink' : 'fill-ink-muted')}
                  >
                    {c}
                  </text>
                )}
              </g>
            ))}
          </svg>
        )}
        {active !== null && (
          <div
            role="status"
            className="pointer-events-none absolute top-0 z-10 w-max min-w-44 rounded-control border border-line bg-surface px-3 py-2 text-xs shadow-overlay"
            style={
              centre(active) > width / 2
                ? { right: width - (centre(active) - band / 2) + 6 }
                : { left: centre(active) + band / 2 + 6 }
            }
          >
            <div className="mb-1 text-ink-muted">{titles[active]}</div>
            {series.map((s) => (
              <div key={s.key} className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-1.5 text-ink-muted">
                  <span aria-hidden className={cn('h-0.5 w-3 rounded-full', s.swatch)} />
                  {s.label}
                </span>
                <MoneyText
                  amount={s.values[active]!}
                  currency={currency}
                  locale={locale}
                  className="text-[13px] font-semibold"
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
