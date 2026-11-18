import { cn } from '@/lib/cn';

/**
 * Progress toward a target as a ring that fills clockwise from twelve
 * o'clock, with the percentage set in the display serif at its centre.
 * Decorative: the caller states the progress in text as well.
 */
export function ProgressRing({
  progress,
  size = 48,
  tone = 'brand',
  className,
}: {
  /** 0–1; values outside are clamped. */
  progress: number;
  size?: number;
  tone?: 'brand' | 'positive' | 'warning' | 'negative';
  className?: string;
}) {
  const value = Math.min(Math.max(progress, 0), 1);
  const stroke = size >= 96 ? 7 : size >= 56 ? 5 : 4;
  const r = (size - stroke) / 2;
  const percent = Math.round(value * 100);
  const color = {
    brand: 'stroke-brand',
    positive: 'stroke-positive',
    warning: 'stroke-warning-mark',
    negative: 'stroke-negative',
  }[tone];
  return (
    <span
      aria-hidden
      className={cn('relative inline-flex shrink-0 items-center justify-center', className)}
      style={{ width: size, height: size }}
    >
      <svg viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 -rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          className="stroke-sunken"
        />
        {value > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={stroke}
            pathLength={1}
            strokeDasharray={`${value} 1`}
            strokeLinecap={value < 1 ? 'butt' : undefined}
            className={cn(color, 'ring-draw')}
            style={{ '--ring-value': value } as React.CSSProperties}
          />
        )}
      </svg>
      <span
        className={cn(
          'display relative leading-none text-ink',
          size >= 96 ? 'text-[28px]' : size >= 56 ? 'text-[17px]' : 'text-[13px]',
        )}
      >
        {percent}
        <span className="text-[0.7em] text-ink-muted">%</span>
      </span>
    </span>
  );
}
