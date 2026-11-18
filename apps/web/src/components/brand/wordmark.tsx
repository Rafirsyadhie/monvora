import { cn } from '@/lib/cn';

/**
 * Monvora's mark: an M whose right stroke climbs higher than its left, drawn
 * as a ledger trend line on a petrol tile. Pure SVG, colors from tokens.
 */
export function MonvoraMark({ className, tone = 'ink' }: { className?: string; tone?: Tone }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className={cn('size-6 shrink-0', className)}
      focusable="false"
    >
      <rect
        width="24"
        height="24"
        rx="6"
        className={tone === 'rail' ? 'fill-rail-accent' : 'fill-brand'}
      />
      <path
        d="M6.5 17.5V10.5l5 5 6-7.5v9.5"
        fill="none"
        strokeWidth="2.25"
        strokeLinecap="square"
        strokeLinejoin="miter"
        className={tone === 'rail' ? 'stroke-rail-accent-ink' : 'stroke-brand-ink'}
      />
    </svg>
  );
}

type Tone = 'ink' | 'rail';

/** Monvora wordmark: the mark and the name, set in the display serif. */
export function Wordmark({ className, tone = 'ink' }: { className?: string; tone?: Tone }) {
  return (
    <span
      className={cn(
        'flex items-center gap-2.5 font-display text-[19px] font-medium leading-none tracking-[-0.01em]',
        tone === 'rail' ? 'text-rail-ink' : 'text-ink',
        className,
      )}
    >
      <MonvoraMark tone={tone} className="size-[22px]" />
      Monvora
    </span>
  );
}
