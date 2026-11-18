import { cn } from '@/lib/cn';

const monthFormat = new Map<string, Intl.DateTimeFormat>();

/**
 * A date as a small calendar leaf: the month above, the day in the display
 * serif. Decorative; the full date is always written in the row as well.
 */
export function DateChip({
  date,
  locale,
  tone = 'plain',
  className,
}: {
  /** ISO date, YYYY-MM-DD. */
  date: string;
  locale: string;
  /** "soon" tints the leaf for dates in the next few days. */
  tone?: 'plain' | 'soon' | 'muted';
  className?: string;
}) {
  let format = monthFormat.get(locale);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
    monthFormat.set(locale, format);
  }
  const month = format.format(new Date(`${date}T00:00:00Z`)).replace('.', '');
  const day = Number(date.slice(8, 10));
  return (
    <span
      aria-hidden
      className={cn(
        'flex w-11 shrink-0 flex-col items-center overflow-hidden rounded-control border text-center',
        tone === 'soon'
          ? 'border-brand/40 bg-brand-soft'
          : tone === 'muted'
            ? 'border-line bg-sunken opacity-70'
            : 'border-line bg-surface',
        className,
      )}
    >
      <span
        className={cn(
          'w-full py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em]',
          tone === 'soon' ? 'bg-brand text-brand-ink' : 'bg-sunken text-ink-muted',
        )}
      >
        {month}
      </span>
      <span className="display pb-1 pt-0.5 text-[19px] leading-none text-ink">{day}</span>
    </span>
  );
}

/** A date this many days away or fewer gets the "soon" leaf everywhere. */
export const SOON_DAYS = 3;

/** "soon" for dates from today up to SOON_DAYS ahead, else "plain". */
export function chipTone(today: string, date: string): 'soon' | 'plain' {
  const days = daysUntil(today, date);
  return days >= 0 && days <= SOON_DAYS ? 'soon' : 'plain';
}

/** Whole days from `today` to `date` (both ISO dates). */
export function daysUntil(today: string, date: string): number {
  return Math.round(
    (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
  );
}
