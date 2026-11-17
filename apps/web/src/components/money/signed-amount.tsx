import type { CurrencyCode, TransactionType } from '@monvora/shared';
import { useFormat } from '@/features/me/api';
import { MoneyText } from './money-text';

/** An amount signed by type: income +green, expense −ink, transfer muted. */
export function SignedAmount({
  amount,
  currency,
  type,
  className,
}: {
  amount: string;
  currency: CurrencyCode;
  type: TransactionType;
  className?: string;
}) {
  const fmt = useFormat();
  if (type === 'income') {
    return (
      <MoneyText
        amount={amount}
        currency={currency}
        locale={fmt.locale}
        sign="always"
        tone="positive"
        className={className}
      />
    );
  }
  if (type === 'expense') {
    return (
      <MoneyText
        amount={`-${amount}`}
        currency={currency}
        locale={fmt.locale}
        className={className}
      />
    );
  }
  return (
    <MoneyText
      amount={amount}
      currency={currency}
      locale={fmt.locale}
      tone="muted"
      className={className}
    />
  );
}
