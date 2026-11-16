import { addMonths, endOfMonth, startOfMonth, type IsoDate } from '@monvora/shared';
import { Dec, toScale, type Decimal } from './decimal.js';

/** Payoff simulations stop here (50 years): beyond that, the debt is effectively never repaid. */
export const MAX_PAYOFF_MONTHS = 600;

/**
 * The next due date on or after `today` for a monthly due day. A due day past
 * the end of a short month falls on its last day (the 31st → 30 April).
 */
export function nextDueDate(dueDay: number, today: IsoDate): IsoDate {
  const inMonth = (monthStart: IsoDate) => {
    const last = Number(endOfMonth(monthStart).slice(8, 10));
    return `${monthStart.slice(0, 8)}${String(Math.min(dueDay, last)).padStart(2, '0')}`;
  };
  const thisMonth = inMonth(startOfMonth(today));
  return thisMonth >= today ? thisMonth : inMonth(addMonths(startOfMonth(today), 1));
}

export type PayoffEstimate =
  | {
      /** Monthly payments until the balance reaches zero (the last one may be smaller). */
      months: number;
      totalInterest: string;
      totalPaid: string;
      finalPayment: string;
    }
  | {
      months: null;
      /** Why it never ends, for the UI. */
      reason: 'payment_too_low' | 'too_long';
      /** Interest in the first month, which the payment must exceed. */
      firstMonthInterest: string;
    };

/**
 * Months to repay `balance` (owed, positive) paying `payment` every month, with
 * interest at `annualRate` percent a year added monthly (rate ÷ 12) before each
 * payment. An estimate: real statements may compound daily or add fees.
 */
export function payoffEstimate(input: {
  balance: string;
  annualRate: string;
  payment: string;
}): PayoffEstimate {
  const monthlyRate = new Dec(input.annualRate).dividedBy(1200);
  const payment = new Dec(input.payment);
  let balance: Decimal = new Dec(input.balance);
  const firstMonthInterest = toScale(balance.times(monthlyRate));
  if (balance.lessThanOrEqualTo(0)) {
    return {
      months: 0,
      totalInterest: toScale('0'),
      totalPaid: toScale('0'),
      finalPayment: toScale('0'),
    };
  }
  if (payment.lessThanOrEqualTo(firstMonthInterest)) {
    return { months: null, reason: 'payment_too_low', firstMonthInterest };
  }
  let totalInterest: Decimal = new Dec(0);
  let totalPaid: Decimal = new Dec(0);
  for (let month = 1; month <= MAX_PAYOFF_MONTHS; month += 1) {
    const interest = new Dec(toScale(balance.times(monthlyRate)));
    totalInterest = totalInterest.plus(interest);
    balance = balance.plus(interest);
    const finalPayment = Dec.min(payment, balance);
    totalPaid = totalPaid.plus(finalPayment);
    balance = balance.minus(finalPayment);
    if (balance.lessThanOrEqualTo(0)) {
      return {
        months: month,
        totalInterest: toScale(totalInterest),
        totalPaid: toScale(totalPaid),
        finalPayment: toScale(finalPayment),
      };
    }
  }
  return { months: null, reason: 'too_long', firstMonthInterest };
}
