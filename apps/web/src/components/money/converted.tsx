import { RATE_SOURCE_LABEL, type CurrencyCode } from '@monvora/shared';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/dates';
import { MoneyText } from './money-text';

/** A secondary "≈ Rp 480.000" under an amount held in another currency. */
export function ConvertedAmount({
  amount,
  currency,
  locale,
  className,
}: {
  /** null when no exchange rate was available. */
  amount: string | null;
  currency: CurrencyCode;
  locale: string;
  className?: string;
}) {
  if (amount === null) {
    return <span className={cn('text-xs text-ink-muted', className)}>No rate yet</span>;
  }
  return (
    <span className={cn('text-xs text-ink-muted', className)}>
      ≈ <MoneyText amount={amount} currency={currency} locale={locale} tone="muted" />
    </span>
  );
}

/**
 * "1 USD = Rp 16.000". Rates below 1 (e.g. IDR → USD) keep six significant
 * digits so they don't round to zero. Display only: the rate itself is a string.
 */
export function formatRate(rate: string, from: CurrencyCode, to: CurrencyCode, locale: string) {
  const small = Number(rate) < 1;
  const formatter = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: to,
    ...(small ? { maximumSignificantDigits: 6 } : { maximumFractionDigits: 4 }),
  });
  return `1 ${from} = ${formatter.format(rate as unknown as number)}`;
}

/** The rate behind a conversion, always with its ECB publication date. */
export function RateNote({
  rate,
  from,
  to,
  effectiveDate,
  dateLocale,
  locale,
  prefix,
  className,
}: {
  rate: string;
  from: CurrencyCode;
  to: CurrencyCode;
  effectiveDate: string;
  dateLocale: string;
  locale: string;
  prefix?: string;
  className?: string;
}) {
  return (
    <span className={cn('text-xs text-ink-muted', className)}>
      {prefix && <>{prefix} </>}
      <span className="figures">{formatRate(rate, from, to, locale)}</span> · {RATE_SOURCE_LABEL},{' '}
      {formatDate(effectiveDate, dateLocale)}
    </span>
  );
}
