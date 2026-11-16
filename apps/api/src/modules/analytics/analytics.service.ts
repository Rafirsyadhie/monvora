import {
  endOfMonth,
  listTransactionsQuerySchema,
  todayIn,
  type AnalyticsDto,
  type AnalyticsQuery,
  type AnalyticsRange,
  type CategoryBreakdownItem,
  type CurrencyCode,
  type MonthTotals,
  type TopCategory,
} from '@monvora/shared';
import {
  amountChange,
  dec,
  financialPerformance,
  monthKeys,
  savingsRate,
  toScale,
} from '@monvora/finance';
import type { AuthContext } from '../../auth/types.js';
import type { AppDatabase } from '../../db/client.js';
import { withUser } from '../../db/rls.js';
import { AppError } from '../../http/errors.js';
import { loadMe } from '../me/me.service.js';
import { spendingByCategory } from '../overview/overview.repository.js';
import { previousRange } from '../overview/overview.service.js';
import * as transactionsRepo from '../transactions/transactions.repository.js';
import * as repo from './analytics.repository.js';

const TOP = 5;
const share = (part: string, total: string) =>
  dec(total).isZero() ? 0 : dec(part).dividedBy(total).toNumber();

/**
 * Income, spending and cash flow over the last 6, 12 or 24 months, from the
 * base-currency amounts stored with each transaction. Transfers are never
 * income or spending; unconverted transactions are counted, not guessed.
 */
export async function getAnalytics(
  db: AppDatabase,
  auth: AuthContext,
  query: AnalyticsQuery,
): Promise<AnalyticsDto> {
  return withUser(db, auth, async (tx) => {
    const me = await loadMe(tx, auth);
    const currency = me.profile.baseCurrency as CurrencyCode;
    const today = todayIn(me.profile.timezone);
    const current = today.slice(0, 7);
    const range = query.months as AnalyticsRange;
    const focusMonth = query.month ?? current;
    if (focusMonth > current) {
      const message = 'Choose this month or an earlier one.';
      throw new AppError('VALIDATION_ERROR', message, [{ path: 'month', message }]);
    }

    // Month by month, oldest first; the current month includes entries dated later this month.
    const keys = monthKeys(current, range);
    const from = `${keys[0]}-01`;
    const to = endOfMonth(today);
    const byMonth = new Map(
      (await repo.monthlyTotals(tx, auth.userId, from, to)).map((r) => [r.month, r]),
    );
    const months: MonthTotals[] = keys.map((key) => {
      const r = byMonth.get(key);
      const income = r?.income ?? '0.0000';
      const expenses = r?.expenses ?? '0.0000';
      const net = toScale(dec(income).minus(expenses));
      return {
        month: key,
        income,
        expenses,
        net,
        savingsRate: savingsRate(income, net),
        transactionCount: r?.count ?? 0,
        unconvertedCount: r?.unconverted ?? 0,
        partial: key === current,
      };
    });

    // The focus month against the month before (cut to the same day while it's running).
    const fFrom = `${focusMonth}-01`;
    const fTo = endOfMonth(fFrom);
    const prev = previousRange('month', fFrom, fTo, today);
    const base = listTransactionsQuerySchema.parse({});
    const totals = async (a: string, b: string) => {
      const t = await transactionsRepo.totals(tx, auth.userId, { ...base, from: a, to: b });
      return {
        income: t.income,
        expenses: t.expenses,
        net: toScale(dec(t.income).minus(t.expenses)),
      };
    };
    const now = await totals(fFrom, fTo);
    const before = await totals(prev.from, prev.to);
    const spent = await spendingByCategory(tx, auth.userId, fFrom, fTo);
    const spentBefore = await spendingByCategory(tx, auth.userId, prev.from, prev.to);
    const previousOf = new Map(spentBefore.map((c) => [c.categoryId, c]));
    const categories: CategoryBreakdownItem[] = spent.map((c) => {
      const previous = previousOf.get(c.categoryId)?.amount ?? '0.0000';
      return {
        categoryId: c.categoryId,
        name: c.name,
        amount: c.amount,
        share: share(c.amount, now.expenses),
        count: Number(c.count),
        previous,
        change: amountChange(c.amount, previous),
      };
    });
    for (const c of spentBefore) {
      if (spent.some((s) => s.categoryId === c.categoryId)) continue;
      categories.push({
        categoryId: c.categoryId,
        name: c.name,
        amount: '0.0000',
        share: 0,
        count: 0,
        previous: c.amount,
        change: amountChange('0', c.amount),
      });
    }

    // Performance over complete months since tracking started.
    const first = await repo.firstActivity(tx, auth.userId);
    const performance = financialPerformance(months, first ? first.slice(0, 7) : null);

    // The largest categories over the whole range, month by month.
    const cells = await repo.categoryMonthly(tx, auth.userId, from, to);
    const rangeSpending = toScale(months.reduce((s, m) => s.plus(m.expenses), dec('0')));
    const byCategory = new Map<string, { name: string; months: Map<string, string> }>();
    for (const c of cells) {
      const entry = byCategory.get(c.categoryId) ?? { name: c.name, months: new Map() };
      entry.months.set(c.month, c.amount);
      byCategory.set(c.categoryId, entry);
    }
    const firstActive = first?.slice(0, 7) ?? null;
    const topCategories: TopCategory[] = [...byCategory.entries()]
      .map(([categoryId, { name, months: m }]) => {
        const series = keys.map((k) => m.get(k) ?? '0.0000');
        const total = toScale(series.reduce((s, v) => s.plus(v), dec('0')));
        const completeSum = keys.reduce(
          (s, k, i) => (k !== current && firstActive && k >= firstActive ? s.plus(series[i]!) : s),
          dec('0'),
        );
        return {
          categoryId,
          name,
          total,
          share: share(total, rangeSpending),
          monthlyAverage:
            performance.monthsWithData === 0
              ? null
              : toScale(completeSum.dividedBy(performance.monthsWithData)),
          series,
        };
      })
      .sort((a, b) => dec(b.total).comparedTo(a.total) || a.name.localeCompare(b.name))
      .slice(0, TOP);

    return {
      currency,
      today,
      range,
      months,
      focus: {
        month: focusMonth,
        from: fFrom,
        to: fTo,
        partial: focusMonth === current,
        ...now,
        previous: { month: prev.from.slice(0, 7), from: prev.from, to: prev.to, ...before },
        changes: {
          income: amountChange(now.income, before.income),
          expenses: amountChange(now.expenses, before.expenses),
          net: amountChange(now.net, before.net),
        },
        categories,
      },
      topCategories,
      performance,
      unconvertedCount: months.reduce((n, m) => n + m.unconvertedCount, 0),
    };
  });
}
