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
      title: 'Navigation rail (deep petrol, both themes)',
      tokens: [
        { name: 'rail', role: 'Rail and phone top bar' },
        { name: 'rail-raised', role: 'Active and hovered links' },
        { name: 'rail-muted', role: 'Link text on the rail' },
        { name: 'rail-accent', role: 'Active bar, rail call to action' },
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
    spec: 'Newsreader 28–34 · 460',
    className: 'display text-[34px] leading-[1.15]',
    sample: 'Overview',
  },
  {
    name: 'Section',
    spec: 'Newsreader 20 / 25 · 460',
    className: 'display text-[20px] leading-tight',
    sample: 'Recent activity',
  },
  {
    name: 'Eyebrow',
    spec: '11 · medium, caps, +0.09em',
    className: 'text-[11px] font-medium uppercase tracking-[0.09em] text-ink-subtle',
    sample: 'Money',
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
          <span className="text-xs text-ink-muted">Headline figure · Newsreader, tabular</span>
          <MoneyText amount="4617500" currency="IDR" className="display text-[32px]" />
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

const UI_FAMILY = 'Hanken Grotesk Variable';

interface Measurement {
  ones: number;
  eights: number;
}

/** Specimen of the chosen face, with a live check that its digits are tabular. */
export function TypefaceSpecimen() {
  const [measurement, setMeasurement] = useState<Measurement | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await document.fonts.load(`500 16px "${UI_FAMILY}"`, '0123456789Rp');
      const probe = document.createElement('span');
      probe.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:500 16px "${UI_FAMILY}";font-variant-numeric:tabular-nums`;
      document.body.append(probe);
      probe.textContent = '1111111111';
      const ones = probe.getBoundingClientRect().width;
      probe.textContent = '8888888888';
      const eights = probe.getBoundingClientRect().width;
      probe.remove();
      if (!cancelled) setMeasurement({ ones, eights });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const tabular = measurement ? Math.abs(measurement.ones - measurement.eights) < 0.5 : null;

  return (
    <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div>
        <p className="flex items-center gap-2">
          <span className="text-[15px] font-semibold text-ink">Hanken Grotesk</span>
          <Tag tone="brand">In use</Tag>
        </p>
        <p className="mt-1 text-ink-muted">
          A warm, compact grotesk that stays calm at small sizes. One family everywhere: interface,
          figures, tables and headings. Weights in use: 400, 500, 600.
        </p>
        <p className="mt-4 text-2xl font-semibold tracking-tight text-ink">
          Clarity for every financial decision.
        </p>
        <p className="mt-2 flex gap-6 text-ink">
          <span className="font-normal">Regular 400</span>
          <span className="font-medium">Medium 500</span>
          <span className="font-semibold">Semibold 600</span>
        </p>
      </div>
      <div className="border-y border-line-strong py-3">
        <p className="figures text-2xl font-semibold tracking-tight text-ink">Rp 1.250.000.000</p>
        <p className="figures mt-2 flex flex-col text-sm text-ink">
          <span>Rp 111.111.111</span>
          <span>Rp 888.888.888</span>
        </p>
        <p className="mt-3 text-xs text-ink-muted">
          {measurement == null
            ? 'Measuring digit widths…'
            : tabular
              ? `Tabular digits verified (${measurement.ones.toFixed(1)}px = ${measurement.eights.toFixed(1)}px), so amounts align in columns.`
              : `Digits differ in width (${measurement.ones.toFixed(1)}px vs ${measurement.eights.toFixed(1)}px).`}
        </p>
      </div>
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
