import { convertAmount, dec, nextDueDate, toScale } from '@monvora/finance';
import {
  addDays,
  addMonths,
  daysBetween,
  endOfMonth,
  listTransactionsQuerySchema,
  MAX_PACE_DAYS,
  presetRange,
  todayIn,
  type BudgetDto,
  type CategorySpending,
  type CurrencyCode,
  type DueSoon,
  type SpendingPace,
  type OverviewDto,
  type OverviewPeriod,
  type OverviewQuery,
  type UpcomingItem,
} from '@monvora/shared';
import type { AuthContext } from '../../auth/types.js';
import type { AppDatabase } from '../../db/client.js';
import { withUser } from '../../db/rls.js';
import * as accountsRepo from '../accounts/accounts.repository.js';
import { summarize, toAccountDto, withBaseValues } from '../accounts/accounts.service.js';
import type { RateService } from '../exchange-rates/rates.service.js';
import { termsFor as debtTerms } from '../debts/debts.repository.js';
import { listGoals as listGoalRows } from '../goals/goals.repository.js';
import { earmarkSummary, toGoalDto } from '../goals/goals.service.js';
import { openOccurrences } from '../recurring/recurring.repository.js';
import { upcoming } from '../recurring/recurring.service.js';
import { budgetsWithProgress } from '../budgets/budgets.service.js';
import { loadMe } from '../me/me.service.js';
import {
  loadInputs as loadNetWorthInputs,
  netWorthSnapshot,
} from '../networth/networth.service.js';
import * as transactionsRepo from '../transactions/transactions.repository.js';
import { toTransactionDto } from '../transactions/transactions.service.js';
import * as repo from './overview.repository.js';

const TOP_CATEGORIES = 6;
const RECENT_COUNT = 6;

/** The period just before, in full: the previous week, month or year, or the same length. */
export function previousPeriod(
  period: OverviewPeriod,
  from: string,
  to: string,
): { from: string; to: string } {
  let prev: { from: string; to: string };
  switch (period) {
    case 'week':
      prev = { from: addDays(from, -7), to: addDays(to, -7) };
      break;
    case 'month':
    case 'last_month': {
      const start = addMonths(from, -1);
      prev = { from: start, to: endOfMonth(start) };
      break;
    }
    case 'year': {
      const year = Number(from.slice(0, 4)) - 1;
      prev = { from: `${year}-01-01`, to: `${year}-12-31` };
      break;
    }
    case 'custom': {
      const days = daysBetween(from, to) + 1;
      prev = { from: addDays(from, -days), to: addDays(from, -1) };
      break;
    }
  }
  return prev;
}

/**
 * The comparison period: the one before, the same length. While the current
 * period is still running, only the same number of days is compared ("this
 * month so far" against "last month, same point").
 */
export function previousRange(
  period: OverviewPeriod,
  from: string,
  to: string,
  today: string,
): { from: string; to: string; partial: boolean } {
  const prev = previousPeriod(period, from, to);
  const running = today >= from && today <= to;
  if (!running) return { ...prev, partial: false };
  const sameEnd = addDays(prev.from, daysBetween(from, today));
  return { from: prev.from, to: sameEnd < prev.to ? sameEnd : prev.to, partial: true };
}

/** Running totals from `from`, one per day for `days` days. */
function cumulative(daily: Map<string, string>, from: string, days: number): string[] {
  const out: string[] = [];
  let sum = dec('0');
  for (let i = 0; i < days; i += 1) {
    const amount = daily.get(addDays(from, i));
    if (amount) sum = sum.plus(amount);
    out.push(toScale(sum));
  }
  return out;
}

/** Day-by-day spending for the period so far and the previous period in full. */
export function spendingPace(
  daily: Map<string, string>,
  period: { from: string; to: string },
  previous: { from: string; to: string },
  today: string,
): SpendingPace | null {
  const days = daysBetween(period.from, period.to) + 1;
  if (days > MAX_PACE_DAYS) return null;
  const elapsed =
    today < period.from ? 0 : today > period.to ? days : daysBetween(period.from, today) + 1;
  return {
    days,
    current: cumulative(daily, period.from, elapsed),
    previous: cumulative(daily, previous.from, daysBetween(previous.from, previous.to) + 1),
    previousFrom: previous.from,
    previousTo: previous.to,
  };
}

/**
 * What's due in the next 7 days: recurring expenses and debt payments (never
 * income, never transfers between your own accounts), in the base currency.
 */
export async function dueSoonTotal(
  rates: RateService,
  items: UpcomingItem[],
  currency: CurrencyCode,
  today: string,
): Promise<DueSoon> {
  const due = items.filter((i) => i.kind === 'debt' || i.type === 'expense');
  let total = dec('0');
  let unpriced = 0;
  for (const item of due) {
    if (item.amount === null) {
      unpriced += 1;
    } else if (item.currency === currency) {
      total = total.plus(item.amount);
    } else {
      const quote = await rates.quote(item.currency, currency, today);
      if (quote) total = total.plus(convertAmount(item.amount, quote.rate));
      else unpriced += 1;
    }
  }
  return {
    total: toScale(total),
    count: due.length,
    unpricedCount: unpriced,
    next: due[0] ? { date: due[0].date, label: due[0].label } : null,
  };
}

const SEVERITY: Record<BudgetDto['current']['status'], number> = {
  over: 0,
  near_limit: 1,
  spending_fast: 2,
  on_track: 3,
};

export async function getOverview(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  query: OverviewQuery,
): Promise<OverviewDto> {
  const loaded = await withUser(db, auth, async (tx) => {
    const me = await loadMe(tx, auth);
    const currency = me.profile.baseCurrency;
    const today = todayIn(me.profile.timezone);
    const { from, to } =
      query.period === 'custom'
        ? { from: query.from!, to: query.to! }
        : presetRange(query.period, today, me.profile.weekStartsOn);
    const prev = previousRange(query.period, from, to, today);
    const prevFull = previousPeriod(query.period, from, to);
    const base = listTransactionsQuerySchema.parse({});
    const paceDays = daysBetween(from, to) + 1 <= MAX_PACE_DAYS;
    const daily = paceDays
      ? new Map(
          (await repo.dailyExpenses(tx, auth.userId, prevFull.from, to)).map((d) => [
            d.date,
            d.amount,
          ]),
        )
      : new Map<string, string>();

    const sums = await transactionsRepo.totals(tx, auth.userId, { ...base, from, to });
    const prevSums = await transactionsRepo.totals(tx, auth.userId, {
      ...base,
      from: prev.from,
      to: prev.to,
    });

    const groups = await repo.spendingByCategory(tx, auth.userId, from, to);
    const total = groups.reduce((s, g) => s.plus(g.amount), dec('0'));
    const share = (amount: string) =>
      total.isZero() ? 0 : dec(amount).dividedBy(total).toNumber();
    const categories: CategorySpending[] = groups.slice(0, TOP_CATEGORIES).map((g) => ({
      categoryId: g.categoryId,
      name: g.name,
      amount: g.amount,
      share: share(g.amount),
      count: Number(g.count),
    }));
    const rest = groups.slice(TOP_CATEGORIES);
    const restAmount = toScale(rest.reduce((s, g) => s.plus(g.amount), dec('0')));

    const budgets = (await budgetsWithProgress(tx, auth.userId, today, false))
      .filter((b) => b.current.state === 'current')
      .sort(
        (a, b) =>
          SEVERITY[a.current.status] - SEVERITY[b.current.status] ||
          b.current.used - a.current.used,
      );

    const accounts = (
      await accountsRepo.listAccounts(tx, auth.userId, { includeArchived: false })
    ).map(toAccountDto);

    const recent = await transactionsRepo.listTransactions(
      tx,
      auth.userId,
      { ...base, to: today, limit: RECENT_COUNT },
      undefined,
    );

    const goalRows = await listGoalRows(tx, auth.userId, false);
    const goals = goalRows.map((g) => toGoalDto(g, today));
    const coming = await upcoming(tx, auth.userId, today, 7);
    const open = await openOccurrences(tx, auth.userId);

    // Debt payments due within the week (owed liabilities with a due day).
    const liabilities = accounts.filter(
      (a) => a.class === 'liability' && dec(a.balance).lessThan(0),
    );
    const terms = await debtTerms(
      tx,
      auth.userId,
      liabilities.map((a) => a.id),
    );
    const weekEnd = addDays(today, 7);
    const debtsDue: UpcomingItem[] = [];
    for (const t of terms) {
      if (!t.dueDay) continue;
      const date = nextDueDate(t.dueDay, today);
      const account = liabilities.find((a) => a.id === t.accountId)!;
      if (date <= weekEnd) {
        debtsDue.push({
          date,
          label: `${account.name} payment due`,
          type: 'transfer',
          amount: t.minimumPayment,
          currency: account.currency,
          confirmFirst: false,
          href: `/app/debts/${account.id}`,
          kind: 'debt',
        });
      }
    }
    const recurringItems: UpcomingItem[] = coming.map(({ date, rule }) => ({
      date,
      label: rule.description || rule.category?.name || 'Transfer',
      type: rule.type,
      amount: rule.amount,
      currency: rule.currency,
      confirmFirst: rule.confirmFirst,
      href: `/app/recurring/${rule.id}`,
      kind: 'recurring',
    }));

    const upcomingAll = [...recurringItems, ...debtsDue].sort((a, b) =>
      a.date < b.date ? -1 : a.date > b.date ? 1 : 0,
    );
    return {
      netWorthInputs: await loadNetWorthInputs(tx, auth),
      upcomingAll,
      goals,
      upcoming: upcomingAll.slice(0, 8),
      pace: spendingPace(daily, { from, to }, prevFull, today),
      pendingConfirmations: open.filter((o) => o.status === 'pending').length,
      period: query.period,
      from,
      to,
      today,
      currency,
      statement: {
        income: sums.income,
        expenses: sums.expenses,
        net: toScale(dec(sums.income).minus(sums.expenses)),
        transactionCount: Number(sums.count) - Number(sums.transferCount),
        transferCount: Number(sums.transferCount),
        unconvertedCount: Number(sums.unconvertedCount),
      },
      previous: {
        from: prev.from,
        to: prev.to,
        partial: prev.partial,
        income: prevSums.income,
        expenses: prevSums.expenses,
        net: toScale(dec(prevSums.income).minus(prevSums.expenses)),
        incomeChange: toScale(dec(sums.income).minus(prevSums.income)),
        expensesChange: toScale(dec(sums.expenses).minus(prevSums.expenses)),
      },
      spending: {
        total: toScale(total),
        categories,
        other:
          rest.length === 0
            ? null
            : {
                amount: restAmount,
                share: share(restAmount),
                count: rest.reduce((n, g) => n + Number(g.count), 0),
                categoryCount: rest.length,
              },
      },
      budgets,
      accounts,
      recent: recent.slice(0, RECENT_COUNT).map(toTransactionDto),
      hasTransactions: recent.length > 0 || (await repo.hasTransactions(tx, auth.userId)),
    };
  });

  // Balances in the base currency at today's ECB rate (may call Frankfurter, so
  // it runs after the database transaction).
  const { netWorthInputs, upcomingAll, ...overview } = loaded;
  const { accounts, rateDate } = await withBaseValues(
    rates,
    overview.currency,
    overview.today,
    overview.accounts,
  );
  return {
    ...overview,
    netWorth: await netWorthSnapshot(rates, netWorthInputs),
    dueSoon: await dueSoonTotal(rates, upcomingAll, overview.currency, overview.today),
    goals: overview.goals.filter((g) => g.status === 'active').slice(0, 3),
    earmarks: await earmarkSummary(
      rates,
      overview.currency,
      overview.today,
      overview.accounts,
      overview.goals,
    ),
    accounts: { summary: summarize(accounts, overview.currency, rateDate), list: accounts },
  };
}
