import {
  INSIGHT_RULES,
  addDays,
  endOfMonth,
  todayIn,
  type CurrencyCode,
  type InsightDto,
  type InsightsDto,
  type InsightTone,
} from '@monvora/shared';
import {
  averageSpending,
  cashFlowStreak,
  cashShortfall,
  categoryChanges,
  convertAmount,
  dec,
  incomeDrop,
  largeExpenses,
  monthKeys,
  nextDueDate,
  occurrencesBetween,
  possibleSubscriptions,
  spendingChange,
  toScale,
  type CategoryMonths,
  type InsightMonth,
} from '@monvora/finance';
import type { AuthContext } from '../../auth/types.js';
import type { AppDatabase } from '../../db/client.js';
import { withUser } from '../../db/rls.js';
import * as accountsRepo from '../accounts/accounts.repository.js';
import { toAccountDto, withBaseValues } from '../accounts/accounts.service.js';
import * as analyticsRepo from '../analytics/analytics.repository.js';
import { termsFor } from '../debts/debts.repository.js';
import type { RateService } from '../exchange-rates/rates.service.js';
import { loadMe } from '../me/me.service.js';
import { listRules, openOccurrences } from '../recurring/recurring.repository.js';
import { labelOf, scheduleOf } from '../recurring/recurring.service.js';
import * as repo from './insights.repository.js';

const LIQUID = ['cash', 'bank', 'e_wallet'];
const LIMITS = { increases: 2, decreases: 1, largeExpenses: 2, subscriptions: 3, total: 8 };
const TONE_ORDER: Record<InsightTone, number> = { attention: 0, info: 1, positive: 2 };

const normal = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ');
const transactionsHref = (params: Record<string, string>) =>
  `/app/transactions?${new URLSearchParams({ period: 'custom', ...params })}`;
const monthsBetween = (a: string, b: string) =>
  (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 +
  Number(b.slice(5, 7)) -
  Number(a.slice(5, 7)) +
  1;

/**
 * Rule-based insights from recorded data (see INSIGHT_RULES). Month-to-month
 * rules only look at complete months since the person started recording, so
 * months before that never read as zero.
 */
export async function getInsights(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
): Promise<InsightsDto> {
  const g = await withUser(db, auth, async (tx) => {
    const me = await loadMe(tx, auth);
    const base = me.profile.baseCurrency as CurrencyCode;
    const today = todayIn(me.profile.timezone);
    const last = monthKeys(today.slice(0, 7), 2)[0]!;
    const first = (await analyticsRepo.firstActivity(tx, auth.userId))?.slice(0, 7) ?? null;
    const completeMonths = first && first <= last ? monthsBetween(first, last) : 0;

    // The last complete month and up to three before it, all since recording started.
    const keys = completeMonths ? monthKeys(last, Math.min(4, completeMonths)) : [];
    const from = keys.length ? `${keys[0]}-01` : today;
    const to = endOfMonth(`${last}-01`);
    const totals = keys.length ? await analyticsRepo.monthlyTotals(tx, auth.userId, from, to) : [];
    const byMonth = new Map(totals.map((t) => [t.month, t]));
    const months: (InsightMonth & { count: number })[] = keys.map((k) => ({
      month: k,
      income: byMonth.get(k)?.income ?? '0',
      expenses: byMonth.get(k)?.expenses ?? '0',
      count: byMonth.get(k)?.count ?? 0,
    }));
    const cells = keys.length ? await analyticsRepo.categoryMonthly(tx, auth.userId, from, to) : [];
    const categories = new Map<string, CategoryMonths>();
    for (const c of cells) {
      const entry = categories.get(c.categoryId) ?? { id: c.categoryId, name: c.name, amounts: {} };
      entry.amounts[c.month] = c.amount;
      categories.set(c.categoryId, entry);
    }

    const recentFrom = addDays(today, -(INSIGHT_RULES.largeExpense.windowDays - 1));
    const historyFrom = addDays(recentFrom, -INSIGHT_RULES.largeExpense.historyDays);
    const recent = await repo.expenses(tx, auth.userId, recentFrom, today);
    const history = await repo.amountsByCategory(
      tx,
      auth.userId,
      historyFrom,
      addDays(recentFrom, -1),
    );

    const subscriptionKeys =
      completeMonths >= INSIGHT_RULES.subscription.months
        ? monthKeys(last, INSIGHT_RULES.subscription.months)
        : [];
    const payments = subscriptionKeys.length
      ? await repo.expenses(tx, auth.userId, `${subscriptionKeys[0]}-01`, to)
      : [];

    const rules = (await listRules(tx, auth.userId)).filter((r) => r.r.status === 'active');
    const accounts = (
      await accountsRepo.listAccounts(tx, auth.userId, { includeArchived: false })
    ).map(toAccountDto);
    const owed = accounts.filter((a) => a.class === 'liability' && dec(a.balance).lessThan(0));
    return {
      base,
      today,
      last,
      completeMonths,
      months,
      categories: [...categories.values()],
      recent,
      history,
      subscriptionKeys,
      payments,
      rules,
      pending: (await openOccurrences(tx, auth.userId)).filter((o) => o.status === 'pending'),
      accounts,
      owed,
      terms: await termsFor(
        tx,
        auth.userId,
        owed.map((a) => a.id),
      ),
    };
  });

  const insights: InsightDto[] = [];
  const { months, last, today } = g;
  const lastFrom = `${last}-01`;
  const lastTo = endOfMonth(lastFrom);
  const yardstick = averageSpending(months.slice(0, -1).length ? months.slice(0, -1) : months);
  const basisOf = (used: typeof months) => ({
    from: `${used[0]!.month}-01`,
    to: endOfMonth(`${used.at(-1)!.month}-01`),
    transactionCount: used.reduce((n, m) => n + m.count, 0),
  });

  // Month to month (needs the last complete month and the three before it).
  if (months.length >= 4) {
    const basis = basisOf(months);
    const spending = spendingChange(months);
    if (spending) {
      insights.push({
        id: `spending_change:${last}`,
        rule: 'spending_change',
        tone: dec(spending.change.amount).greaterThan(0) ? 'attention' : 'positive',
        basis,
        href: transactionsHref({ from: lastFrom, to: lastTo, type: 'expense' }),
        ...spending,
      });
    }
    const income = incomeDrop(months);
    if (income) {
      insights.push({
        id: `income_drop:${last}`,
        rule: 'income_drop',
        tone: 'attention',
        basis,
        href: transactionsHref({ from: lastFrom, to: lastTo, type: 'income' }),
        ...income,
      });
    }
    const changes = categoryChanges(
      last,
      months.slice(0, -1).map((m) => m.month),
      g.categories,
      yardstick,
    );
    const ups = changes
      .filter((c) => dec(c.change.amount).greaterThan(0))
      .slice(0, LIMITS.increases);
    const downs = changes
      .filter((c) => dec(c.change.amount).lessThan(0))
      .slice(0, LIMITS.decreases);
    for (const c of [...ups, ...downs]) {
      insights.push({
        id: `category_change:${c.category.id}:${last}`,
        rule: 'category_change',
        tone: dec(c.change.amount).greaterThan(0) ? 'attention' : 'positive',
        basis,
        href: transactionsHref({ from: lastFrom, to: lastTo, category: c.category.id }),
        ...c,
      });
    }
  }

  const streak = cashFlowStreak(months);
  if (streak) {
    const used = months.filter((m) => streak.months.some((s) => s.month === m.month));
    insights.push({
      id: `cash_flow_streak:${last}`,
      rule: 'cash_flow_streak',
      tone: 'attention',
      basis: basisOf(used),
      href: transactionsHref({ from: `${used[0]!.month}-01`, to: lastTo }),
      ...streak,
    });
  }

  for (const f of largeExpenses(g.recent, g.history, yardstick).slice(0, LIMITS.largeExpenses)) {
    insights.push({
      id: `large_expense:${f.row.id}`,
      rule: 'large_expense',
      tone: 'info',
      basis: {
        from: addDays(
          today,
          -(INSIGHT_RULES.largeExpense.windowDays - 1 + INSIGHT_RULES.largeExpense.historyDays),
        ),
        to: today,
        transactionCount: f.historyCount + 1,
      },
      href: transactionsHref({ from: f.row.date, to: f.row.date, category: f.row.categoryId }),
      transaction: {
        id: f.row.id,
        date: f.row.date,
        description: f.row.description,
        amount: toScale(f.row.amount),
      },
      category: { id: f.row.categoryId, name: f.row.categoryName },
      median: f.median,
      multiple: Math.round(f.multiple * 10) / 10,
      historyCount: f.historyCount,
    });
  }

  if (g.subscriptionKeys.length) {
    const covered = new Set(g.rules.map((r) => normal(labelOf(r))).filter(Boolean));
    const found = possibleSubscriptions(g.payments, g.subscriptionKeys, covered);
    for (const s of found.slice(0, LIMITS.subscriptions)) {
      insights.push({
        id: `possible_subscription:${normal(s.description)}:${s.category.id}`,
        rule: 'possible_subscription',
        tone: 'info',
        basis: {
          from: `${g.subscriptionKeys[0]}-01`,
          to: lastTo,
          transactionCount: s.occurrences.length,
        },
        href: transactionsHref({
          from: `${g.subscriptionKeys[0]}-01`,
          to: lastTo,
          q: s.description,
          category: s.category.id,
        }),
        ...s,
      });
    }
  }

  // Cash in everyday accounts against what's scheduled to leave them soon.
  const days = INSIGHT_RULES.cashShortfall.days;
  const until = addDays(today, days - 1);
  const liquid = g.accounts.filter((a) => LIQUID.includes(a.kind) && a.includeInNetWorth);
  const liquidIds = new Set(liquid.map((a) => a.id));
  const toBase = async (amount: string, currency: string) => {
    if (currency === g.base) return amount;
    const quote = await rates.quote(currency as CurrencyCode, g.base, today);
    return quote ? convertAmount(amount, quote.rate) : null;
  };
  const items: { date: string; label: string; amount: string }[] = [];
  const paidByRule = new Set<string>();
  const leavesCash = (r: (typeof g.rules)[number]) =>
    liquidIds.has(r.r.accountId) &&
    (r.r.type === 'expense' ||
      (r.r.type === 'transfer' && !liquidIds.has(r.r.counterAccountId ?? '')));
  for (const r of g.rules.filter(leavesCash)) {
    const start = r.r.nextDate && r.r.nextDate > today ? r.r.nextDate : today;
    const dates = occurrencesBetween(scheduleOf(r.r), start, until, 31);
    const held = g.pending
      .filter((o) => o.ruleId === r.r.id && o.occurrenceDate <= until)
      .map((o) => o.occurrenceDate);
    for (const date of [...held, ...dates]) {
      const amount = await toBase(r.r.amount, r.r.currency);
      if (amount === null) continue;
      items.push({ date, label: labelOf(r), amount });
      if (r.r.type === 'transfer' && r.r.counterAccountId) paidByRule.add(r.r.counterAccountId);
    }
  }
  for (const t of g.terms) {
    if (!t.dueDay || !t.minimumPayment || paidByRule.has(t.accountId)) continue;
    const date = nextDueDate(t.dueDay, today);
    if (date > until) continue;
    const debt = g.owed.find((a) => a.id === t.accountId)!;
    const amount = await toBase(t.minimumPayment, debt.currency);
    if (amount !== null) items.push({ date, label: `${debt.name} minimum payment`, amount });
  }
  if (items.length) {
    const balances = await withBaseValues(rates, g.base, today, liquid);
    const available = toScale(
      balances.accounts.reduce(
        (s, a) => (a.baseBalance === null ? s : s.plus(a.baseBalance)),
        dec('0'),
      ),
    );
    const shortfall = cashShortfall(available, items);
    if (shortfall) {
      insights.push({
        id: `cash_shortfall:${today}`,
        rule: 'cash_shortfall',
        tone: 'attention',
        basis: { from: today, to: until, transactionCount: shortfall.items.length },
        href: '/app/calendar',
        days,
        ...shortfall,
      });
    }
  }

  return {
    currency: g.base,
    today,
    insights: insights
      .sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone])
      .slice(0, LIMITS.total),
    history: { completeMonths: g.completeMonths, trendsReady: g.completeMonths >= 4 },
  };
}
