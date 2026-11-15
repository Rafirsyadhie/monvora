import { useEffect, useState } from 'react';
import { Tag } from '@/components/ui/feedback';
import { MoneyText } from '@/components/money/money-text';
import { cn } from '@/lib/cn';

/** Re-renders when the resolved theme (data-theme on <html>) changes. */
function useResolvedTheme(): string {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme ?? 'light');
  useEffect(() => {
    const observer = new MutationObserver(() =>
      setTheme(document.documentElement.dataset.theme ?? 'light'),
    );
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);
  return theme;
}

function luminance(hex: string): number {
  const v = hex.replace('#', '');
  const channels = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

function tokenValue(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
}

const SWATCH_GROUPS: { title: string; tokens: { name: string; role: string; text?: boolean }[] }[] =
  [
    {
      title: 'Surfaces & rules',
      tokens: [
        { name: 'canvas', role: 'Page ground' },
        { name: 'surface', role: 'Inputs, overlays' },
        { name: 'sunken', role: 'Hover, tracks' },
        { name: 'line', role: 'Hairline rules' },
        { name: 'line-strong', role: 'Control borders' },
      ],
    },
    {
      title: 'Ink',
      tokens: [
        { name: 'ink', role: 'Primary text, figures', text: true },
        { name: 'ink-muted', role: 'Secondary text', text: true },
        { name: 'ink-subtle', role: 'Placeholders, meta', text: true },
      ],
    },
    {
      title: 'Accent (the only one)',
      tokens: [
        { name: 'brand', role: 'Primary action, active, progress', text: true },
        { name: 'brand-soft', role: 'Selected background' },
      ],
    },
    {
      title: 'Meaning, never decoration',
      tokens: [
        { name: 'positive', role: 'Income, gains', text: true },
        { name: 'negative', role: 'Over budget, errors', text: true },
        { name: 'warning', role: 'Approaching a limit', text: true },
      ],
    },
  ];

export function ColorTokens() {
  useResolvedTheme();
  const canvas = tokenValue('canvas');
  return (
    <div className="grid gap-8 sm:grid-cols-2">
      {SWATCH_GROUPS.map((group) => (
        <div key={group.title}>
          <h3 className="text-[13px] font-medium text-ink">{group.title}</h3>
          <ul className="mt-2">
            {group.tokens.map((t) => {
              const hex = tokenValue(t.name);
              const ratio = t.text && /^#[0-9a-f]{6}$/i.test(hex) ? contrast(hex, canvas) : null;
              return (
                <li
                  key={t.name}
                  className="flex items-center gap-3 border-b border-line py-2 last:border-b-0"
                >
                  <span
                    aria-hidden
                    className="size-8 shrink-0 border border-line"
                    style={{ background: `var(--${t.name})` }}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-ink">{t.name}</p>
                    <p className="text-xs text-ink-muted">{t.role}</p>
                  </div>
                  <div className="text-right text-xs">
                    <p className="figures text-ink-muted">{hex}</p>
                    {ratio !== null && (
                      <p className={cn('figures', ratio >= 4.5 ? 'text-ink' : 'text-negative')}>
                        {ratio.toFixed(1)}:1 on canvas
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

const TYPE_SCALE = [
  {
    name: 'Page title',
    spec: '20 / 28 · semibold',
    className: 'text-xl font-semibold tracking-tight',
    sample: 'Overview',
  },
  {
    name: 'Section',
    spec: '15 / 22 · semibold',
    className: 'text-[15px] font-semibold',
    sample: 'Recent activity',
  },
  {
    name: 'Body',
    spec: '14 / 20 · regular',
    className: 'text-sm',
    sample: 'Transfers move money between your own accounts, so they never count as spending.',
  },
  {
    name: 'Meta',
    spec: '12 / 16 · regular, muted',
    className: 'text-xs text-ink-muted',
    sample: 'Groceries · BCA Debit',
  },
];

export function TypeScale() {
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <ul>
        {TYPE_SCALE.map((t) => (
          <li
            key={t.name}
            className="grid grid-cols-[7rem_minmax(0,1fr)] items-baseline gap-4 border-b border-line py-3 last:border-b-0"
          >
            <div>
              <p className="text-xs font-medium text-ink">{t.name}</p>
              <p className="figures text-xs text-ink-subtle">{t.spec}</p>
            </div>
            <p className={cn('text-ink', t.className)}>{t.sample}</p>
          </li>
        ))}
      </ul>
      <div>
        <p className="text-xs font-medium text-ink">Figures</p>
        <p className="text-xs text-ink-muted">
          Tabular and lining, so columns of amounts align digit for digit.
        </p>
        <div className="mt-3 border-y border-line-strong">
          {[
            ['Salary', '8950000', 'positive'],
            ['Freelance', '3500000', 'positive'],
            ['Rent', '-3200000', 'plain'],
            ['Groceries', '-1240000', 'plain'],
            ['Transport', '-311500', 'plain'],
          ].map(([label, amount, tone]) => (
            <div
              key={label}
              className="flex justify-between border-b border-line py-1.5 text-sm last:border-b-0"
            >
              <span className="text-ink-muted">{label}</span>
              <MoneyText
                amount={amount!}
                currency="IDR"
                sign="always"
                tone={tone as 'positive' | 'plain'}
              />
            </div>
          ))}
        </div>
        <div className="mt-4 flex items-baseline justify-between">
          <span className="text-xs text-ink-muted">Large figure · 30 / 36 · semibold</span>
          <MoneyText
            amount="4617500"
            currency="IDR"
            className="text-3xl font-semibold tracking-tight"
          />
        </div>
        <div className="mt-2 flex items-baseline justify-between">
          <span className="text-xs text-ink-muted">Other currencies keep their decimals</span>
          <MoneyText
            amount="1234.5"
            currency="USD"
            locale="en-US"
            className="text-lg font-semibold"
          />
        </div>
      </div>
    </div>
  );
}

const CANDIDATES = [
  {
    family: 'Hanken Grotesk Variable',
    name: 'Hanken Grotesk',
    note: 'Warm, compact grotesk. Calm at small sizes.',
  },
  {
    family: 'IBM Plex Sans Variable',
    name: 'IBM Plex Sans',
    note: 'Engineered and precise; more technical voice.',
  },
  {
    family: 'Public Sans Variable',
    name: 'Public Sans',
    note: 'Neutral and institutional; very legible.',
  },
] as const;

interface Measurement {
  ones: number;
  eights: number;
}

/** Measures whether each candidate really has tabular digits (equal widths). */
export function TypefaceLab({
  selected,
  onSelect,
}: {
  selected: string;
  onSelect: (family: string) => void;
}) {
  const [measurements, setMeasurements] = useState<Record<string, Measurement>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await Promise.all(
        CANDIDATES.map((c) => document.fonts.load(`500 16px "${c.family}"`, '0123456789Rp')),
      );
      const result: Record<string, Measurement> = {};
      for (const c of CANDIDATES) {
        const probe = document.createElement('span');
        probe.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:500 16px "${c.family}";font-variant-numeric:tabular-nums`;
        document.body.append(probe);
        probe.textContent = '1111111111';
        const ones = probe.getBoundingClientRect().width;
        probe.textContent = '8888888888';
        const eights = probe.getBoundingClientRect().width;
        probe.remove();
        result[c.family] = { ones, eights };
      }
      if (!cancelled) setMeasurements(result);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="grid gap-px overflow-hidden border border-line bg-line md:grid-cols-3">
      {CANDIDATES.map((c) => {
        const m = measurements[c.family];
        const tabular = m ? Math.abs(m.ones - m.eights) < 0.5 : null;
        const isSelected = selected === c.family;
        return (
          <button
            key={c.family}
            type="button"
            onClick={() => onSelect(c.family)}
            aria-pressed={isSelected}
            className={cn(
              'flex flex-col gap-3 bg-surface p-4 text-left outline-none transition-colors duration-150',
              'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand',
              isSelected ? 'bg-brand-soft' : 'hover:bg-sunken',
            )}
            style={{ fontFamily: `"${c.family}"` }}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="text-[15px] font-semibold text-ink">{c.name}</span>
              {isSelected && <Tag tone="brand">In use</Tag>}
            </span>
            <span className="text-sm text-ink-muted">{c.note}</span>
            <span className="figures text-2xl font-semibold tracking-tight text-ink">
              Rp 1.250.000.000
            </span>
            <span className="figures flex flex-col text-sm text-ink">
              <span>Rp 111.111.111</span>
              <span>Rp 888.888.888</span>
            </span>
            <span className="text-xs text-ink-muted">
              {m == null
                ? 'Measuring digit widths…'
                : tabular
                  ? `Tabular digits verified (${m.ones.toFixed(1)}px = ${m.eights.toFixed(1)}px)`
                  : `Digits differ in width (${m.ones.toFixed(1)}px vs ${m.eights.toFixed(1)}px)`}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function ShapeRules() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <figure className="flex flex-col gap-3">
        <div className="flex h-20 items-center justify-center rounded-control border border-line-strong bg-surface text-xs text-ink-muted">
          6px
        </div>
        <figcaption className="text-xs text-ink-muted">
          <span className="font-medium text-ink">Controls.</span> Buttons, inputs, selects,
          segments.
        </figcaption>
      </figure>
      <figure className="flex flex-col gap-3">
        <div className="flex h-20 items-center justify-center rounded-overlay border border-line bg-surface text-xs text-ink-muted shadow-overlay">
          10px
        </div>
        <figcaption className="text-xs text-ink-muted">
          <span className="font-medium text-ink">Overlays.</span> Dialogs, menus, popovers. The only
          surfaces with a shadow.
        </figcaption>
      </figure>
      <figure className="flex flex-col gap-3">
        <div className="flex h-20 items-center justify-center gap-2 border border-dashed border-line-strong">
          <Tag tone="positive">Paid</Tag>
          <Tag tone="warning">Near limit</Tag>
        </div>
        <figcaption className="text-xs text-ink-muted">
          <span className="font-medium text-ink">Pills.</span> Status tags and switch tracks only.
        </figcaption>
      </figure>
      <figure className="flex flex-col gap-3">
        <div className="flex h-20 flex-col justify-center gap-2 border border-dashed border-line-strong px-4">
          <span className="block h-1.5 w-full bg-sunken">
            <span className="block h-full w-2/3 bg-brand" />
          </span>
          <span className="block h-2.5 w-4/5 bg-ink-subtle" />
        </div>
        <figcaption className="text-xs text-ink-muted">
          <span className="font-medium text-ink">Square.</span> Data marks: bars, meters, skeletons.
          Sections are divided by rules, not cards.
        </figcaption>
      </figure>
    </div>
  );
}
