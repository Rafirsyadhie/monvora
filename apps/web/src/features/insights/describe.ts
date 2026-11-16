import { INSIGHT_RULES, type CurrencyCode, type InsightDto } from '@monvora/shared';
import { formatDate, formatMonth, formatRange } from '@/lib/dates';
import { formatMoney } from '@/lib/money';

export interface InsightText {
  title: string;
  detail: string;
  /** The numbers it rests on, for "How this was worked out". */
  evidence: { label: string; value: string }[];
  /** The rule, in words. */
  rule: string;
  /** What it was computed from. */
  basis: string;
  /** Extra action, besides seeing the transactions. */
  action: { label: string; href: string } | null;
}

const pct = (n: number | null) => (n === null ? '' : `${Math.round(Math.abs(n) * 100)}%`);

function listMonths(months: string[], locale: string) {
  const names = months.map((m) => formatMonth(m, locale, 'short'));
  return names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** Plain words for an insight, with every figure it rests on. */
export function describeInsight(
  i: InsightDto,
  currency: CurrencyCode,
  locale: string,
  dateLocale: string,
): InsightText {
  const money = (amount: string) => formatMoney(amount, currency, { locale }).text;
  const month = (m: string) => formatMonth(m, dateLocale);
  const basis = `Based on ${i.basis.transactionCount} ${i.basis.transactionCount === 1 ? 'entry' : 'entries'} from ${formatRange(i.basis.from, i.basis.to, dateLocale)}.`;
  const historyRange = (h: { month: string }[]) =>
    h.length
      ? `${formatMonth(h[0]!.month, dateLocale, 'short')} – ${formatMonth(h.at(-1)!.month, dateLocale, 'shortYear')}`
      : '';
  const historyRows = (h: { month: string; amount: string }[]) =>
    h.map((x) => ({ label: month(x.month), value: money(x.amount) }));

  switch (i.rule) {
    case 'spending_change':
    case 'income_drop':
    case 'category_change': {
      const up = !i.change.amount.startsWith('-');
      const subject =
        i.rule === 'category_change'
          ? i.category.name
          : i.rule === 'income_drop'
            ? 'Income'
            : 'Spending';
      const title =
        i.rule === 'spending_change'
          ? `You spent ${pct(i.change.percent)} ${up ? 'more' : 'less'} in ${month(i.month)}`
          : `${subject} was ${pct(i.change.percent)} ${up ? 'higher' : 'lower'} in ${month(i.month)}`;
      const ratio =
        i.rule === 'category_change'
          ? INSIGHT_RULES.categoryChange.minRatio
          : i.rule === 'income_drop'
            ? INSIGHT_RULES.incomeDrop.minRatio
            : INSIGHT_RULES.spendingChange.minRatio;
      return {
        title,
        detail: `${money(i.amount)} against an average of ${money(i.average)} in ${historyRange(i.history)}.`,
        evidence: [
          ...historyRows(i.history),
          { label: `${month(i.month)} (compared)`, value: money(i.amount) },
          { label: 'Average of the 3 months before', value: money(i.average) },
          {
            label: 'Difference',
            value: `${money(i.change.amount)} (${up ? '+' : '−'}${pct(i.change.percent)})`,
          },
        ],
        rule: `Shown when the last complete month differs from the average of the three before it by ${Math.round(ratio * 100)}% or more${i.rule === 'category_change' ? ', the category had spending in at least two of those months, and the difference is at least 5% of your average monthly spending' : ''}. Transfers never count.`,
        basis,
        action: null,
      };
    }
    case 'cash_flow_streak':
      return {
        title: `You spent more than you earned ${i.months.length} months in a row`,
        detail: `${listMonths(
          i.months.map((m) => m.month),
          dateLocale,
        )}: ${money(i.totalNet.replace(/^-/, ''))} more went out than came in.`,
        evidence: i.months.map((m) => ({
          label: month(m.month),
          value: `${money(m.income)} in, ${money(m.expenses)} out (${money(m.net)})`,
        })),
        rule: `Shown when spending exceeded income in at least ${INSIGHT_RULES.cashFlowStreak.months} complete months in a row, ending last month. Transfers between your accounts never count.`,
        basis,
        action: null,
      };
    case 'large_expense':
      return {
        title: `${i.transaction.description || 'An expense'} was ${i.multiple}× your usual ${i.category.name} spend`,
        detail: `${money(i.transaction.amount)} on ${formatDate(i.transaction.date, dateLocale)}, against a typical ${money(i.median)}.`,
        evidence: [
          { label: 'This expense', value: money(i.transaction.amount) },
          {
            label: `Median of ${i.historyCount} earlier ${i.category.name} expenses`,
            value: money(i.median),
          },
          { label: 'Times the median', value: `${i.multiple}×` },
        ],
        rule: `Shown for expenses in the last ${INSIGHT_RULES.largeExpense.windowDays} days that are at least ${INSIGHT_RULES.largeExpense.multiple}× the median of the same category over the ${INSIGHT_RULES.largeExpense.historyDays} days before, when there are at least ${INSIGHT_RULES.largeExpense.minHistory} expenses to compare with.`,
        basis,
        action: null,
      };
    case 'possible_subscription':
      return {
        title: `${i.description} looks like a monthly payment`,
        detail: `About ${money(i.averageAmount)} once a month in ${listMonths(
          i.occurrences.map((o) => o.month),
          dateLocale,
        )}. Set it up as recurring to see it coming.`,
        evidence: i.occurrences.map((o) => ({
          label: formatDate(o.date, dateLocale),
          value: money(o.amount),
        })),
        rule: `Shown when the same description and category appear exactly once in each of the last ${INSIGHT_RULES.subscription.months} complete months, with amounts within ${Math.round(INSIGHT_RULES.subscription.tolerance * 100)}% of each other, and no recurring transaction covers it.`,
        basis,
        action: { label: 'Set up as recurring', href: '/app/recurring' },
      };
    case 'cash_shortfall':
      return {
        title: `Bills due in the next ${i.days} days are more than your everyday money`,
        detail: `${money(i.outflows)} is due by ${formatDate(i.basis.to, dateLocale)}; your cash, bank and e-wallet accounts hold ${money(i.available)}. That’s ${money(i.shortfall)} short.`,
        evidence: [
          ...i.items.map((x) => ({
            label: `${formatDate(x.date, dateLocale)} · ${x.label}`,
            value: money(x.amount),
          })),
          { label: 'Due in total', value: money(i.outflows) },
          { label: 'In cash, bank and e-wallets', value: money(i.available) },
        ],
        rule: `Shown when recurring payments from everyday accounts and debt minimums due in the next ${i.days} days add up to more than those accounts hold today (at today’s ECB rate for other currencies).`,
        basis: `Based on ${i.items.length} scheduled ${i.items.length === 1 ? 'payment' : 'payments'} from ${formatRange(i.basis.from, i.basis.to, dateLocale)}.`,
        action: null,
      };
  }
}
