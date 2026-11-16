import {
  addDays,
  endOfMonth,
  listTransactionsQuerySchema,
  todayIn,
  type CurrencyCode,
  type ReportAccountLine,
  type ReportBudgetLine,
  type ReportCategoryLine,
  type ReportDebtLine,
  type ReportDto,
  type ReportGoalLine,
  type ReportMonthLine,
  type ReportQuery,
} from '@monvora/shared';
import { amountChange, balanceOn, dec, monthKeys, savingsRate, toScale } from '@monvora/finance';
import type { AuthContext } from '../../auth/types.js';
import type { AppDatabase } from '../../db/client.js';
import { withUser } from '../../db/rls.js';
import { AppError } from '../../http/errors.js';
import * as accountsRepo from '../accounts/accounts.repository.js';
import { toAccountDto } from '../accounts/accounts.service.js';
import { monthlyTotals } from '../analytics/analytics.repository.js';
import { budgetsWithProgress } from '../budgets/budgets.service.js';
import type { RateService } from '../exchange-rates/rates.service.js';
import { listGoals } from '../goals/goals.repository.js';
import { toGoalDto } from '../goals/goals.service.js';
import { loadMe } from '../me/me.service.js';
import { dailyChanges } from '../networth/networth.repository.js';
import { loadInputs, seriesFor } from '../networth/networth.service.js';
import { previousRange } from '../overview/overview.service.js';
import * as transactionsRepo from '../transactions/transactions.repository.js';
import * as repo from './reports.repository.js';

const LARGEST = 10;

function lines(
  rows: { categoryId: string; name: string; amount: string; count: number }[],
  total: string,
): ReportCategoryLine[] {
  return rows.map((r) => ({
    categoryId: r.categoryId,
    name: r.name,
    amount: r.amount,
    share: dec(total).isZero() ? 0 : dec(r.amount).dividedBy(total).toNumber(),
    count: Number(r.count),
  }));
}

/**
 * A monthly or yearly report: the statement, where money came from and went,
 * account balances at both ends, net worth, budgets, goals, debt payments and
 * the largest expenses. Built from the stored base-currency amounts; transfers
 * are never income or spending.
 */
export async function getReport(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  query: ReportQuery,
): Promise<ReportDto> {
  const report = await withUser(db, auth, async (tx) => {
    const me = await loadMe(tx, auth);
    const currency = me.profile.baseCurrency as CurrencyCode;
    const today = todayIn(me.profile.timezone);
    const monthly = query.period === 'month';
    const key = monthly
      ? (query.month ?? today.slice(0, 7))
      : String(query.year ?? today.slice(0, 4));
    const from = monthly ? `${key}-01` : `${key}-01-01`;
    const to = monthly ? endOfMonth(from) : `${key}-12-31`;
    if (from > today) {
      const message = 'Choose a period that has already started.';
      throw new AppError('VALIDATION_ERROR', message, [
        { path: monthly ? 'month' : 'year', message },
      ]);
    }
    const partial = to >= today;

    const base = listTransactionsQuerySchema.parse({});
    const totals = (a: string, b: string) =>
      transactionsRepo.totals(tx, auth.userId, { ...base, from: a, to: b });
    const now = await totals(from, to);
    const net = toScale(dec(now.income).minus(now.expenses));
    const prev = previousRange(query.period, from, to, today);
    const before = await totals(prev.from, prev.to);
    const prevNet = toScale(dec(before.income).minus(before.expenses));

    let months: ReportMonthLine[] | null = null;
    if (!monthly) {
      const byMonth = new Map(
        (await monthlyTotals(tx, auth.userId, from, to)).map((m) => [m.month, m]),
      );
      months = monthKeys(`${key}-12`, 12).map((m) => {
        const r = byMonth.get(m);
        const income = r?.income ?? '0.0000';
        const expenses = r?.expenses ?? '0.0000';
        const n = toScale(dec(income).minus(expenses));
        return { month: m, income, expenses, net: n, savingsRate: savingsRate(income, n) };
      });
    }

    // Balances at both ends of the period, in each account's currency.
    const changes = await dailyChanges(tx, auth.userId);
    const dayBefore = addDays(from, -1);
    const accounts: ReportAccountLine[] = (
      await accountsRepo.listAccounts(tx, auth.userId, { includeArchived: true })
    )
      .map(toAccountDto)
      .filter((a) => a.openingDate <= to && !(a.archivedAt && a.archivedAt.slice(0, 10) < from))
      .map((a) => {
        const series = {
          id: a.id,
          class: a.class,
          currency: a.currency,
          openingBalance: a.openingBalance,
          openingDate: a.openingDate,
        };
        const opening = toScale(balanceOn(series, changes, dayBefore));
        const closing = partial ? a.balance : toScale(balanceOn(series, changes, to));
        return {
          id: a.id,
          name: a.name,
          kind: a.kind,
          class: a.class,
          currency: a.currency,
          opening,
          closing,
          change: toScale(dec(closing).minus(opening)),
          archived: Boolean(a.archivedAt),
        };
      });

    const budgets: ReportBudgetLine[] = (
      await budgetsWithProgress(tx, auth.userId, partial ? today : to, false)
    )
      // Budgets of the report's rhythm (or one-off), whose period overlaps the report:
      // a budget that started later shows its first period, which doesn't belong here.
      .filter(
        (b) =>
          (b.period === 'custom' || b.period === (monthly ? 'month' : 'year')) &&
          b.current.start <= to &&
          b.current.end >= from,
      )
      .map((b) => ({
        id: b.id,
        name: b.name,
        start: b.current.start,
        end: b.current.end,
        limit: b.current.limit,
        spent: b.current.spent,
        remaining: b.current.remaining,
        used: b.current.used,
        status: b.current.status,
      }));

    const moved = new Map(
      (await repo.goalMovements(tx, auth.userId, from, to)).map((m) => [m.goalId, m.amount]),
    );
    const goals: ReportGoalLine[] = (await listGoals(tx, auth.userId, false)).map((row) => {
      const g = toGoalDto(row, today);
      return {
        id: g.id,
        name: g.name,
        currency: g.currency,
        targetAmount: g.targetAmount,
        targetDate: g.targetDate,
        allocated: g.allocated,
        movedInPeriod: moved.get(g.id) ?? '0.0000',
        progress: g.progress,
        status: g.status,
      };
    });

    const paidInto = new Map(
      (await repo.debtPaymentsBetween(tx, auth.userId, from, to)).map((p) => [p.accountId, p]),
    );
    const debts: ReportDebtLine[] = accounts
      .filter((a) => a.class === 'liability')
      .map((a) => {
        const p = paidInto.get(a.id);
        const paid = p?.paid ?? '0.0000';
        const interest = p?.interest ?? '0.0000';
        const fees = p?.fees ?? '0.0000';
        return {
          accountId: a.id,
          name: a.name,
          currency: a.currency,
          paid,
          interest,
          fees,
          charges: toScale(dec(interest).plus(fees)),
          principal: toScale(dec(paid).minus(interest).minus(fees)),
          // Owed is the negative part of the balance; a card in credit owes nothing.
          outstanding: toScale(dec(a.closing).lessThan(0) ? dec(a.closing).negated() : dec('0')),
        };
      })
      .filter((d) => !dec(d.paid).isZero() || !dec(d.outstanding).isZero());

    const largestExpenses = (await repo.largestExpenses(tx, auth.userId, from, to, LARGEST)).map(
      (e) => ({
        ...e,
        description: e.description,
        currency: e.currency as CurrencyCode,
      }),
    );

    return {
      head: {
        key,
        from,
        to,
        today,
        partial,
        currency,
        owner: me.profile.displayName ?? auth.email ?? 'Monvora',
      },
      summary: {
        income: now.income,
        expenses: now.expenses,
        net,
        savingsRate: savingsRate(now.income, net),
        transactionCount: Number(now.count) - Number(now.transferCount),
        transferCount: Number(now.transferCount),
        unconvertedCount: Number(now.unconvertedCount),
      },
      previous: {
        from: prev.from,
        to: prev.to,
        partial: prev.partial,
        income: before.income,
        expenses: before.expenses,
        net: prevNet,
        changes: {
          income: amountChange(now.income, before.income),
          expenses: amountChange(now.expenses, before.expenses),
          net: amountChange(net, prevNet),
        },
      },
      income: lines(await repo.categoryTotals(tx, auth.userId, 'income', from, to), now.income),
      expenses: lines(
        await repo.categoryTotals(tx, auth.userId, 'expense', from, to),
        now.expenses,
      ),
      months,
      accounts,
      budgets,
      goals,
      debts,
      largestExpenses,
      inputs: await loadInputs(tx, auth),
    };
  });

  // Net worth on the day before and at the end (today while running), at each date's ECB rate.
  const { head, inputs, ...rest } = report;
  const start = addDays(head.from, -1);
  const end = head.partial ? head.today : head.to;
  const [s, e] = await seriesFor(rates, inputs, [start, end]);
  return {
    period: query.period,
    key: head.key,
    from: head.from,
    to: head.to,
    today: head.today,
    partial: head.partial,
    generatedAt: new Date().toISOString(),
    currency: head.currency,
    owner: head.owner,
    ...rest,
    netWorth: {
      start: { date: start, net: s!.net },
      end: { date: end, net: e!.net },
      change: toScale(dec(e!.net).minus(s!.net)),
      missingRates: s!.missingRates + e!.missingRates,
    },
  };
}
