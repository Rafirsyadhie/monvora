import type { CurrencyCode, PayoffDto } from '@monvora/shared';
import { MoneyText } from '@/components/money/money-text';
import { formatDate } from '@/lib/dates';
import { useFormat } from '../me/api';

/** "Paid off in 23 months (Sep 2028) · about Rp 2.345.678 in interest", or why not. */
export function PayoffText({
  payoff,
  currency,
  short,
}: {
  payoff: PayoffDto;
  currency: CurrencyCode;
  /** Just the date, for lists. */
  short?: boolean;
}) {
  const fmt = useFormat();
  const money = (amount: string) => (
    <MoneyText
      amount={amount}
      currency={currency}
      locale={fmt.locale}
      className="font-medium text-ink"
    />
  );
  if (payoff.months !== null) {
    const when = formatDate(payoff.payoffDate, fmt.dateLocale, 'month');
    if (short) return <>Paid off {when}</>;
    return (
      <>
        At {money(payoff.payment)} a month, paid off in {payoff.months}{' '}
        {payoff.months === 1 ? 'month' : 'months'} ({when}), with about{' '}
        {money(payoff.totalInterest)} in interest.
      </>
    );
  }
  if (payoff.reason === 'no_rate') {
    return short ? (
      <>Add the rate to estimate</>
    ) : (
      <>Add the interest rate to estimate when it’s paid off.</>
    );
  }
  if (payoff.reason === 'payment_too_low') {
    return short ? (
      <span className="text-negative">Payment below interest</span>
    ) : (
      <span className="text-negative">
        {money(payoff.payment)} a month doesn’t cover the monthly interest
        {payoff.firstMonthInterest && <> ({money(payoff.firstMonthInterest)})</>}, so the debt would
        keep growing.
      </span>
    );
  }
  return short ? (
    <>More than 50 years</>
  ) : (
    <>At {money(payoff.payment)} a month it would take more than 50 years.</>
  );
}
