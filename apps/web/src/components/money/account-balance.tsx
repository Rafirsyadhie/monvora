import type { AccountClass, CurrencyCode } from '@monvora/shared';
import { cn } from '@/lib/cn';
import { signOf } from '@/lib/money';
import { MoneyText } from './money-text';

/**
 * A balance read the way people think about it: money owed on a card or loan
 * is shown as "Rp 2.750.000 owed", not as a scary negative. Red is reserved
 * for a real problem, such as an overdrawn bank account.
 */
export function AccountBalance({
  balance,
  accountClass,
  currency,
  locale,
  className,
}: {
  balance: string;
  accountClass: AccountClass;
  currency: CurrencyCode;
  locale: string;
  className?: string;
}) {
  const sign = signOf(balance);
  const magnitude = balance.replace(/^-/, '');
  if (accountClass === 'liability') {
    return (
      <span className={cn('inline-flex items-baseline gap-1.5', className)}>
        <MoneyText amount={magnitude} currency={currency} locale={locale} />
        <span className="text-xs font-normal text-ink-muted">{sign > 0 ? 'credit' : 'owed'}</span>
      </span>
    );
  }
  return (
    <MoneyText
      amount={balance}
      currency={currency}
      locale={locale}
      tone={sign < 0 ? 'negative' : 'plain'}
      className={className}
    />
  );
}
