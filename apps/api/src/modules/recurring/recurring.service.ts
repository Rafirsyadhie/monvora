import { firstOnOrAfter, occurrencesBetween, type RecurrenceRule } from '@monvora/finance';
import {
  addDays,
  todayIn,
  type ConfirmOccurrenceInput,
  type CreateRecurringInput,
  type CreateTransactionInput,
  type CurrencyCode,
  type OccurrenceDto,
  type RecurringDetail,
  type RecurringList,
  type RecurringRuleDto,
  type RecurringRunResult,
  type UpdateRecurringInput,
} from '@monvora/shared';
import type { AuthContext } from '../../auth/types.js';
import type { AppDatabase, AppTransaction } from '../../db/client.js';
import { withUser } from '../../db/rls.js';
import { AppError, pgErrorCode } from '../../http/errors.js';
import { findAccount } from '../accounts/accounts.repository.js';
import { findCategory } from '../categories/categories.repository.js';
import type { RateService } from '../exchange-rates/rates.service.js';
import { loadMe } from '../me/me.service.js';
import { insertTransactionWith, resolveFx } from '../transactions/transactions.service.js';
import * as repo from './recurring.repository.js';

/** At most this many dates per rule in one run (a year of daily dates); the rest follow next run. */
const MAX_PER_RUN = 366;

function fieldError(path: string, message: string): never {
  throw new AppError('VALIDATION_ERROR', message, [{ path, message }]);
}

export const scheduleOf = (r: repo.RuleRow): RecurrenceRule => ({
  frequency: r.frequency,
  interval: r.interval,
  startDate: r.startDate,
  endDate: r.endDate,
});

export function labelOf(row: repo.JoinedRule) {
  return row.r.description || row.categoryName || 'Transfer';
}

export function toRuleDto(
  row: repo.JoinedRule,
  counts = { pending: 0, failed: 0 },
): RecurringRuleDto {
  const r = row.r;
  return {
    id: r.id,
    type: r.type,
    account: {
      id: r.accountId,
      name: row.accountName,
      kind: row.accountKind,
      currency: r.currency as CurrencyCode,
    },
    counterAccount:
      r.counterAccountId && row.counterName && row.counterKind && r.counterCurrency
        ? {
            id: r.counterAccountId,
            name: row.counterName,
            kind: row.counterKind,
            currency: r.counterCurrency as CurrencyCode,
          }
        : null,
    category:
      r.categoryId && row.categoryName
        ? {
            id: r.categoryId,
            name: row.categoryName,
            parentName: row.parentName,
            archived: Boolean(row.categoryArchivedAt),
          }
        : null,
    amount: r.amount,
    currency: r.currency as CurrencyCode,
    counterAmount: r.counterAmount,
    description: r.description,
    notes: r.notes,
    frequency: r.frequency,
    interval: r.interval,
    startDate: r.startDate,
    endDate: r.endDate,
    confirmFirst: r.confirmFirst,
    status: r.status,
    nextDate: r.nextDate,
    pendingCount: counts.pending,
    failedCount: counts.failed,
    version: r.version,
    createdAt: r.createdAt.toISOString(),
  };
}

function toOccurrenceDto(o: repo.OccurrenceRow, rule: repo.JoinedRule): OccurrenceDto {
  return {
    id: o.id,
    ruleId: o.ruleId,
    label: labelOf(rule),
    type: rule.r.type,
    date: o.occurrenceDate,
    status: o.status,
    transactionId: o.transactionId,
    reason: o.reason,
    amount: rule.r.amount,
    currency: rule.r.currency as CurrencyCode,
  };
}

/** The transaction a rule creates for one date (optionally with the real amount of a varying bill). */
function inputFor(
  r: repo.RuleRow,
  date: string,
  overrides: ConfirmOccurrenceInput = {},
): CreateTransactionInput {
  const common = {
    accountId: r.accountId,
    amount: overrides.amount ?? r.amount,
    occurredOn: date,
    description: r.description,
    notes: r.notes,
  };
  if (r.type === 'transfer') {
    const counterAmount = overrides.counterAmount ?? r.counterAmount;
    return {
      type: 'transfer',
      counterAccountId: r.counterAccountId!,
      ...(counterAmount ? { counterAmount } : {}),
      ...common,
    };
  }
  return { type: r.type, categoryId: r.categoryId!, ...common };
}

/** Posting failed for a reason the person can fix (archived account, missing amount, …). */
function postingFailure(error: unknown): string | null {
  if (error instanceof AppError) return error.message;
  if (pgErrorCode(error)?.startsWith('23')) {
    return 'The account or category no longer fits this rule. Edit the rule to fix it.';
  }
  return null;
}

/** Claims one date and posts it (or holds it for confirmation). Null if it was already handled. */
async function postOne(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  base: string,
  rule: repo.RuleRow,
  date: string,
): Promise<keyof RecurringRunResult | null> {
  // The rate is looked up before the database transaction (it may call Frankfurter).
  const fx = rule.confirmFirst ? null : await resolveFx(rates, rule.currency, base, date);
  return withUser(db, auth, async (tx) => {
    const claimed = await repo.claimOccurrence(tx, {
      userId: auth.userId,
      ruleId: rule.id,
      occurrenceDate: date,
      status: rule.confirmFirst ? 'pending' : 'posted',
    });
    if (!claimed) return null; // Another run handled this date.
    if (rule.confirmFirst) return 'pending';
    try {
      // A savepoint: a failed insert leaves the claimed occurrence to be marked failed.
      const transactionId = await tx.transaction((sp) =>
        insertTransactionWith(sp, auth, inputFor(rule, date), fx),
      );
      await repo.resolveOccurrence(tx, claimed.id, { transactionId });
      return 'posted';
    } catch (error) {
      const reason = postingFailure(error);
      if (reason === null) throw error;
      await repo.resolveOccurrence(tx, claimed.id, {
        status: 'failed',
        reason: reason.slice(0, 300),
      });
      return 'failed';
    }
  });
}

/**
 * Posts every due date of the user's active rules up to `today`. Safe to run
 * any number of times, concurrently or not: each date is claimed once.
 */
export async function runDue(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  today: string,
  ruleId?: string,
): Promise<RecurringRunResult> {
  const { rules, base } = await withUser(db, auth, async (tx) => ({
    rules: await repo.dueRules(tx, auth.userId, today, ruleId),
    base: (await loadMe(tx, auth)).profile.baseCurrency,
  }));
  const result: RecurringRunResult = { posted: 0, pending: 0, failed: 0 };
  for (const rule of rules) {
    const schedule = scheduleOf(rule);
    const dates = occurrencesBetween(schedule, rule.nextDate!, today, MAX_PER_RUN);
    for (const date of dates) {
      const outcome = await postOne(db, rates, auth, base, rule, date);
      if (outcome) result[outcome] += 1;
    }
    const last = dates.at(-1);
    const next = firstOnOrAfter(schedule, last ? addDays(last, 1) : rule.nextDate!);
    await withUser(db, auth, (tx) =>
      repo.advanceRule(tx, auth.userId, rule.id, rule.nextDate!, next),
    );
  }
  return result;
}

async function today(tx: AppTransaction, auth: AuthContext) {
  const me = await loadMe(tx, auth);
  return { today: todayIn(me.profile.timezone), base: me.profile.baseCurrency };
}

/** Checks the template like a transaction would be checked, and returns the currencies. */
async function checkTemplate(
  tx: AppTransaction,
  auth: AuthContext,
  input: CreateRecurringInput,
  existing?: repo.RuleRow,
) {
  const account = await findAccount(tx, auth.userId, input.accountId);
  if (!account) fieldError('accountId', 'Choose one of your accounts.');
  if (account.archivedAt && account.id !== existing?.accountId) {
    fieldError('accountId', 'This account is archived. Choose an active one.');
  }
  if (input.type === 'transfer') {
    const counter = await findAccount(tx, auth.userId, input.counterAccountId);
    if (!counter) fieldError('counterAccountId', 'Choose one of your accounts.');
    if (counter.archivedAt && counter.id !== existing?.counterAccountId) {
      fieldError('counterAccountId', 'This account is archived. Choose an active one.');
    }
    const crossCurrency = counter.currency !== account.currency;
    if (crossCurrency && !input.counterAmount) {
      fieldError('counterAmount', `Enter the amount received in ${counter.currency}.`);
    }
    return {
      currency: account.currency,
      counterCurrency: counter.currency,
      counterAmount: crossCurrency ? input.counterAmount! : null,
      categoryId: null,
    };
  }
  const category = await findCategory(tx, auth.userId, input.categoryId);
  if (!category) fieldError('categoryId', 'Choose one of your categories.');
  if (category.kind !== input.type) {
    fieldError(
      'categoryId',
      input.type === 'income' ? 'Choose an income category.' : 'Choose an expense category.',
    );
  }
  if (category.archivedAt && category.id !== existing?.categoryId) {
    fieldError('categoryId', 'This category is archived. Choose an active one.');
  }
  return {
    currency: account.currency,
    counterCurrency: null,
    counterAmount: null,
    categoryId: category.id,
  };
}

function ruleValues(
  input: CreateRecurringInput,
  checked: Awaited<ReturnType<typeof checkTemplate>>,
) {
  return {
    type: input.type,
    accountId: input.accountId,
    currency: checked.currency,
    categoryId: checked.categoryId,
    counterAccountId: input.type === 'transfer' ? input.counterAccountId : null,
    counterCurrency: checked.counterCurrency,
    counterAmount: checked.counterAmount,
    amount: input.amount,
    description: input.description ?? '',
    notes: input.notes || null,
    frequency: input.frequency,
    interval: input.interval,
    startDate: input.startDate,
    endDate: input.endDate ?? null,
    confirmFirst: input.confirmFirst,
  };
}

async function requireRule(tx: AppTransaction, userId: string, id: string) {
  const row = await repo.findRule(tx, userId, id);
  if (!row) throw new AppError('NOT_FOUND', 'Recurring transaction not found.');
  return row;
}

export async function getRule(
  db: AppDatabase,
  auth: AuthContext,
  id: string,
): Promise<RecurringDetail> {
  return withUser(db, auth, async (tx) => {
    const row = await requireRule(tx, auth.userId, id);
    const occurrences = await repo.occurrencesFor(tx, auth.userId, id);
    const counts = {
      pending: occurrences.filter((o) => o.status === 'pending').length,
      failed: occurrences.filter((o) => o.status === 'failed').length,
    };
    const upcoming: string[] = [];
    if (row.r.status === 'active' && row.r.nextDate) {
      upcoming.push(...occurrencesBetween(scheduleOf(row.r), row.r.nextDate, '9999-12-31', 5));
    }
    return {
      ...toRuleDto(row, counts),
      occurrences: occurrences.map((o) => toOccurrenceDto(o, row)),
      upcoming,
    };
  });
}

export async function listRules(db: AppDatabase, auth: AuthContext): Promise<RecurringList> {
  return withUser(db, auth, async (tx) => {
    const rows = await repo.listRules(tx, auth.userId);
    const open = await repo.openOccurrences(tx, auth.userId);
    const byId = new Map(rows.map((r) => [r.r.id, r]));
    const count = (ruleId: string, status: string) =>
      open.filter((o) => o.ruleId === ruleId && o.status === status).length;
    return {
      rules: rows.map((r) =>
        toRuleDto(r, { pending: count(r.r.id, 'pending'), failed: count(r.r.id, 'failed') }),
      ),
      pending: open
        .filter((o) => o.status === 'pending')
        .map((o) => toOccurrenceDto(o, byId.get(o.ruleId)!)),
      failed: open
        .filter((o) => o.status === 'failed')
        .reverse()
        .map((o) => toOccurrenceDto(o, byId.get(o.ruleId)!)),
    };
  });
}

export async function createRule(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  input: CreateRecurringInput,
): Promise<RecurringDetail> {
  const { id, day } = await withUser(db, auth, async (tx) => {
    const { today: day } = await today(tx, auth);
    const checked = await checkTemplate(tx, auth, input);
    const row = await repo.insertRule(tx, {
      userId: auth.userId,
      ...ruleValues(input, checked),
      nextDate: input.startDate,
    });
    return { id: row.id, day };
  });
  // Dates up to today (a rule can start in the past) are posted straight away.
  await runDue(db, rates, auth, day, id);
  return getRule(db, auth, id);
}

export async function updateRule(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  id: string,
  input: UpdateRecurringInput,
): Promise<RecurringDetail> {
  const { version, ...fields } = input;
  const day = await withUser(db, auth, async (tx) => {
    const { today: day } = await today(tx, auth);
    const existing = await requireRule(tx, auth.userId, id);
    const checked = await checkTemplate(tx, auth, fields as CreateRecurringInput, existing.r);
    const values = ruleValues(fields as CreateRecurringInput, checked);
    // Dates already handled are never posted again; the schedule continues after them.
    const lastHandled = await repo.lastHandledDate(tx, auth.userId, id);
    const from =
      lastHandled && addDays(lastHandled, 1) > values.startDate
        ? addDays(lastHandled, 1)
        : values.startDate;
    const next = firstOnOrAfter(scheduleOf({ ...existing.r, ...values }), from);
    const status = next === null ? 'ended' : existing.r.status === 'paused' ? 'paused' : 'active';
    const updated = await repo.updateRule(tx, auth.userId, id, version, {
      ...values,
      nextDate: next,
      status,
    });
    if (!updated) {
      throw new AppError(
        'CONFLICT',
        'This recurring transaction changed since you opened it. Reload and try again.',
      );
    }
    return day;
  });
  await runDue(db, rates, auth, day, id);
  return getRule(db, auth, id);
}

/**
 * Pause holds the schedule; resume continues from today. Dates that passed
 * while paused are not posted afterwards.
 */
export async function setStatus(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  id: string,
  version: number,
  action: 'pause' | 'resume' | 'end',
): Promise<RecurringDetail> {
  const day = await withUser(db, auth, async (tx) => {
    const { today: day } = await today(tx, auth);
    const existing = await requireRule(tx, auth.userId, id);
    let values: Partial<repo.NewRule>;
    if (action === 'pause') {
      if (existing.r.status !== 'active')
        throw new AppError('CONFLICT', 'Only an active schedule can be paused.');
      values = { status: 'paused' };
    } else if (action === 'end') {
      values = { status: 'ended', nextDate: null };
    } else {
      if (existing.r.status !== 'paused')
        throw new AppError('CONFLICT', 'Only a paused schedule can be resumed.');
      const lastHandled = await repo.lastHandledDate(tx, auth.userId, id);
      const candidates = [day, existing.r.startDate, lastHandled ? addDays(lastHandled, 1) : day];
      const from = candidates.sort().at(-1)!;
      const next = firstOnOrAfter(scheduleOf(existing.r), from);
      values = next ? { status: 'active', nextDate: next } : { status: 'ended', nextDate: null };
    }
    const updated = await repo.updateRule(tx, auth.userId, id, version, values);
    if (!updated) {
      throw new AppError(
        'CONFLICT',
        'This recurring transaction changed since you opened it. Reload and try again.',
      );
    }
    return day;
  });
  if (action === 'resume') await runDue(db, rates, auth, day, id);
  return getRule(db, auth, id);
}

export async function deleteRule(db: AppDatabase, auth: AuthContext, id: string) {
  await withUser(db, auth, async (tx) => {
    if (!(await repo.deleteRule(tx, auth.userId, id))) {
      throw new AppError('NOT_FOUND', 'Recurring transaction not found.');
    }
  });
}

/** Posts a held (or failed) occurrence, optionally with the real amount of a bill that varies. */
export async function confirmOccurrence(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  id: string,
  input: ConfirmOccurrenceInput,
): Promise<OccurrenceDto> {
  const { occurrence, rule, base } = await withUser(db, auth, async (tx) => {
    const occurrence = await repo.findOccurrence(tx, auth.userId, id);
    if (!occurrence) throw new AppError('NOT_FOUND', 'Occurrence not found.');
    const rule = await requireRule(tx, auth.userId, occurrence.ruleId);
    return { occurrence, rule, base: (await today(tx, auth)).base };
  });
  const fx = await resolveFx(rates, rule.r.currency, base, occurrence.occurrenceDate);
  return withUser(db, auth, async (tx) => {
    const open = await repo.takeOpenOccurrence(tx, auth.userId, id);
    if (!open) throw new AppError('CONFLICT', 'This date was already posted or skipped.');
    const transactionId = await insertTransactionWith(
      tx,
      auth,
      inputFor(rule.r, open.occurrenceDate, input),
      fx,
    );
    await repo.resolveOccurrence(tx, id, { status: 'posted', transactionId, reason: null });
    return toOccurrenceDto({ ...open, status: 'posted', transactionId, reason: null }, rule);
  });
}

export async function skipOccurrence(
  db: AppDatabase,
  auth: AuthContext,
  id: string,
): Promise<OccurrenceDto> {
  return withUser(db, auth, async (tx) => {
    const open = await repo.takeOpenOccurrence(tx, auth.userId, id);
    if (!open) {
      if (await repo.findOccurrence(tx, auth.userId, id)) {
        throw new AppError('CONFLICT', 'This date was already posted or skipped.');
      }
      throw new AppError('NOT_FOUND', 'Occurrence not found.');
    }
    const rule = await requireRule(tx, auth.userId, open.ruleId);
    await repo.resolveOccurrence(tx, id, { status: 'skipped' });
    return toOccurrenceDto({ ...open, status: 'skipped' }, rule);
  });
}

/** The next dates of the user's active rules within `days` from today, for the Overview. */
export async function upcoming(
  tx: AppTransaction,
  userId: string,
  day: string,
  days: number,
): Promise<{ date: string; rule: RecurringRuleDto }[]> {
  const rows = await repo.listRules(tx, userId);
  const until = addDays(day, days);
  const items: { date: string; rule: RecurringRuleDto }[] = [];
  for (const row of rows) {
    if (row.r.status !== 'active' || !row.r.nextDate) continue;
    const from = row.r.nextDate > day ? row.r.nextDate : day;
    for (const date of occurrencesBetween(scheduleOf(row.r), from, until, 10)) {
      items.push({ date, rule: toRuleDto(row) });
    }
  }
  return items.sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 8);
}
