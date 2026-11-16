import {
  addDays,
  addMonths,
  endOfMonth,
  todayIn,
  type CalendarDay,
  type CalendarDto,
  type CalendarEvent,
  type CalendarQuery,
  type CurrencyCode,
} from '@monvora/shared';
import { dec, occurrencesBetween, toScale } from '@monvora/finance';
import type { AuthContext } from '../../auth/types.js';
import type { AppDatabase, AppTransaction } from '../../db/client.js';
import { withUser } from '../../db/rls.js';
import * as accountsRepo from '../accounts/accounts.repository.js';
import { toAccountDto } from '../accounts/accounts.service.js';
import { termsFor } from '../debts/debts.repository.js';
import { listGoals } from '../goals/goals.repository.js';
import { toGoalDto } from '../goals/goals.service.js';
import { loadMe } from '../me/me.service.js';
import { listRules, openOccurrences } from '../recurring/recurring.repository.js';
import { labelOf, scheduleOf } from '../recurring/recurring.service.js';
import * as repo from './calendar.repository.js';

const UPCOMING_DAYS = 30;
const UPCOMING_LIMIT = 15;

const byDate = (a: CalendarEvent, b: CalendarEvent) =>
  a.date < b.date ? -1 : a.date > b.date ? 1 : 0;

const nextMonth = (month: string) => addMonths(`${month}-01`, 1).slice(0, 7);

/** The day of `month` a monthly due day falls on (the 31st → the month's last day). */
function dueIn(month: string, dueDay: number) {
  const last = Number(endOfMonth(`${month}-01`).slice(8, 10));
  return `${month}-${String(Math.min(dueDay, last)).padStart(2, '0')}`;
}

/**
 * Planned events (not recorded transactions) between two dates: recurring
 * dates still to come, held and failed ones, debt due dates for money still
 * owed, and goal target dates.
 */
async function loadPlans(tx: AppTransaction, userId: string, today: string) {
  const rules = await listRules(tx, userId);
  const owed = (await accountsRepo.listAccounts(tx, userId, { includeArchived: false }))
    .map(toAccountDto)
    .filter((a) => a.class === 'liability' && dec(a.balance).lessThan(0));
  return {
    rules,
    open: await openOccurrences(tx, userId),
    owed,
    terms: await termsFor(
      tx,
      userId,
      owed.map((a) => a.id),
    ),
    goals: (await listGoals(tx, userId, false)).map((row) => toGoalDto(row, today)),
  };
}
type Plans = Awaited<ReturnType<typeof loadPlans>>;

function plannedEvents(plans: Plans, from: string, to: string, today: string): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  const ruleById = new Map(plans.rules.map((r) => [r.r.id, r]));
  for (const row of plans.rules) {
    const r = row.r;
    if (r.status !== 'active' || !r.nextDate) continue;
    const start = r.nextDate > from ? r.nextDate : from;
    for (const date of occurrencesBetween(scheduleOf(r), start, to, 62)) {
      events.push({
        id: `recurring:${r.id}:${date}`,
        kind: 'recurring',
        status: 'scheduled',
        date,
        title: labelOf(row),
        detail: r.confirmFirst ? `${row.accountName} · confirm first` : row.accountName,
        type: r.type,
        amount: r.amount,
        currency: r.currency as CurrencyCode,
        href: `/app/recurring/${r.id}`,
      });
    }
  }
  for (const o of plans.open) {
    if (o.occurrenceDate < from || o.occurrenceDate > to) continue;
    const row = ruleById.get(o.ruleId);
    if (!row) continue;
    events.push({
      id: `occurrence:${o.id}`,
      kind: 'recurring',
      status: o.status === 'failed' ? 'failed' : 'pending',
      date: o.occurrenceDate,
      title: labelOf(row),
      detail: o.status === 'failed' ? (o.reason ?? 'Couldn’t be recorded') : row.accountName,
      type: row.r.type,
      amount: row.r.amount,
      currency: row.r.currency as CurrencyCode,
      href: `/app/recurring/${row.r.id}`,
    });
  }

  // Debt due dates, for money still owed, from the current month on.
  for (const t of plans.terms) {
    if (!t.dueDay) continue;
    const account = plans.owed.find((a) => a.id === t.accountId)!;
    for (let month = from.slice(0, 7); month <= to.slice(0, 7); month = nextMonth(month)) {
      const date = dueIn(month, t.dueDay);
      if (date < from || date > to || month < today.slice(0, 7)) continue;
      events.push({
        id: `debt:${t.accountId}:${date}`,
        kind: 'debt_due',
        status: 'due',
        date,
        title: `${account.name} payment due`,
        detail: t.minimumPayment ? 'Minimum payment' : null,
        type: 'transfer',
        amount: t.minimumPayment,
        currency: account.currency,
        href: `/app/debts/${account.id}`,
      });
    }
  }

  for (const g of plans.goals) {
    if (!g.targetDate || g.targetDate < from || g.targetDate > to) continue;
    events.push({
      id: `goal:${g.id}`,
      kind: 'goal_deadline',
      status: 'deadline',
      date: g.targetDate,
      title: `${g.name} target date`,
      detail:
        g.status === 'achieved'
          ? 'Reached'
          : `${Math.round(g.progress * 100)}% set aside · still to save`,
      type: null,
      amount: g.status === 'achieved' ? null : g.remaining,
      currency: g.currency,
      href: `/app/goals/${g.id}`,
    });
  }
  return events;
}

/** A month at a glance: what happened, what's scheduled, what's due. */
export async function getCalendar(
  db: AppDatabase,
  auth: AuthContext,
  query: CalendarQuery,
): Promise<CalendarDto> {
  return withUser(db, auth, async (tx) => {
    const me = await loadMe(tx, auth);
    const today = todayIn(me.profile.timezone);
    const month = query.month ?? today.slice(0, 7);
    const from = `${month}-01`;
    const to = endOfMonth(from);

    const days = new Map<string, CalendarDay>();
    for (let d = from; d <= to; d = addDays(d, 1)) {
      days.set(d, { date: d, income: '0.0000', expenses: '0.0000', events: [] });
    }
    let income = dec('0');
    let expenses = dec('0');
    let transactionCount = 0;
    for (const t of await repo.transactionsBetween(tx, auth.userId, from, to)) {
      const day = days.get(t.date)!;
      if (t.type !== 'transfer' && t.baseAmount !== null) {
        if (t.type === 'income') {
          day.income = toScale(dec(day.income).plus(t.baseAmount));
          income = income.plus(t.baseAmount);
        } else {
          day.expenses = toScale(dec(day.expenses).plus(t.baseAmount));
          expenses = expenses.plus(t.baseAmount);
        }
      }
      if (t.type !== 'transfer') transactionCount += 1;
      day.events.push({
        id: `transaction:${t.id}`,
        kind: 'transaction',
        status: 'recorded',
        date: t.date,
        title: t.description || t.categoryName || 'Transfer',
        detail: t.type === 'transfer' ? `${t.accountName} → ${t.counterName ?? ''}` : t.accountName,
        type: t.type,
        amount: t.amount,
        currency: t.currency as CurrencyCode,
        href: `/app/transactions?${new URLSearchParams({ period: 'custom', from: t.date, to: t.date })}`,
      });
    }
    const plans = await loadPlans(tx, auth.userId, today);
    for (const e of plannedEvents(plans, from, to, today)) days.get(e.date)?.events.push(e);

    // Coming up: the next 30 days, plus anything still waiting from before today.
    const soon = plannedEvents(plans, today, addDays(today, UPCOMING_DAYS), today);
    const waiting = plans.open.filter((o) => o.occurrenceDate < today);
    const overdue = waiting.length
      ? plannedEvents(plans, waiting[0]!.occurrenceDate, addDays(today, -1), today).filter(
          (e) => e.status === 'pending' || e.status === 'failed',
        )
      : [];
    return {
      month,
      from,
      to,
      today,
      currency: me.profile.baseCurrency as CurrencyCode,
      weekStartsOn: me.profile.weekStartsOn,
      days: [...days.values()],
      totals: {
        income: toScale(income),
        expenses: toScale(expenses),
        net: toScale(income.minus(expenses)),
        transactionCount,
      },
      upcoming: [...overdue, ...soon].sort(byDate).slice(0, UPCOMING_LIMIT),
    };
  });
}
