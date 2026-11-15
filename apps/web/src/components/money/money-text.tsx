import type { CurrencyCode } from '@monvora/shared';
import { cn } from '@/lib/cn';
import { formatMoney, type MoneyFormatOptions } from '@/lib/money';

type Tone = 'plain' | 'positive' | 'negative' | 'muted';

const tones: Record<Tone, string> = {
  plain: 'text-ink',
  positive: 'text-positive',
  negative: 'text-negative',
  muted: 'text-ink-muted',
};

/**
 * Money, typeset: tabular figures, a true minus sign, and a softened fraction
 * on plain amounts. Color is never the only signal; the sign always shows.
 */
export function MoneyText({
  amount,
  currency,
  tone = 'plain',
  className,
  ...options
}: {
  amount: string;
  currency: CurrencyCode;
  tone?: Tone;
  className?: string;
} & MoneyFormatOptions) {
  const parts = formatMoney(amount, currency, options);
  return (
    <span className={cn('figures whitespace-nowrap', tones[tone], className)}>
      {parts.sign}
      {parts.body}
      {parts.fraction && (
        <span className={tone === 'plain' ? 'text-ink-muted' : undefined}>{parts.fraction}</span>
      )}
    </span>
  );
}
