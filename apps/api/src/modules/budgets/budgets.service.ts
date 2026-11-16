import {
  budgetProgress,
  dec,
  limitFor,
  periodContaining,
  recentPeriods,
  shiftPeriod,
  toScale,
  type BudgetSchedule,
  type LimitVersion,
  type PeriodRange,
} from '@monvora/finance';
import {
  startOfWeek,
  todayIn,
  type BudgetDetail,
  type BudgetDto,
  type BudgetList,
  type BudgetPeriodView,
  type CreateBudgetInput,
  type CurrencyCode,
  type UpdateBudgetInput,
} from '@monvora/shared';
import type { AuthContext } from '../../auth/types.js';
import type { AppDatabase, AppTransaction } from '../../db/client.js';
import { withUser } from '../../db/rls.js';
import { withUniqueGuard } from '../../http/db-errors.js';
import { AppError } from '../../http/errors.js';
import { loadMe } from '../me/me.service.js';
import * as repo from './budgets.repository.js';

const HISTORY_LENGTH = 12;
const DUPLICATE_NAME = 'You already have a budget with this name.';

function fieldError(path: string, message: string): never {
  throw new AppError('VALIDATION_ERROR', message, [{ path, message }]);
}

function scheduleOf(row: repo.BudgetRow): BudgetSchedule {
  return { period: row.period, startDate: row.startDate, endDate: row.endDate };
}

/** The period containing today, or the first period if the budget starts later. */
function currentRange(schedule: BudgetSchedule, today: string): PeriodRange {
  return periodContaining(schedule, today < schedule.startDate ? schedule.startDate : today);
}

type DaySpending = { date: string; spent: string; count: number };

function view(
  row: repo.BudgetRow,
  limits: LimitVersion[],
  range: PeriodRange,
  days: DaySpending[],
  today: string,
): BudgetPeriodView {
  let spent = dec('0');
  let transactionCount = 0;
  for (const day of days) {
    if (day.date >= range.start && day.date <= range.end) {
      spent = spent.plus(day.spent);
      transactionCount += Number(day.count);
    }
  }
  const progress = budgetProgress({
    limit: limitFor(limits, range.start),
    spent: toScale(spent),
    range,
    today,
    alertThreshold: row.alertThreshold,
  });
  return { start: range.start, end: range.end, ...progress, transactionCount };
}

interface Loaded {
  rows: repo.BudgetRow[];
  categories: Map<string, BudgetDto['categories']>;
  limits: Map<string, LimitVersion[]>;
}

async function loadRelated(
  tx: AppTransaction,
  userId: string,
  rows: repo.BudgetRow[],
): Promise<Loaded> {
  const ids = rows.map((r) => r.id);
  const categories = new Map<string, BudgetDto['categories']>();
  for (const c of await repo.categoriesFor(tx, userId, ids)) {
    const list = categories.get(c.budgetId) ?? [];
    list.push({
      id: c.id,
      name: c.name,
      parentName: c.parentName,
      archived: Boolean(c.archivedAt),
    });
    categories.set(c.budgetId, list);
  }
  const limits = new Map<string, LimitVersion[]>();
  for (const l of await repo.limitsFor(tx, userId, ids)) {
    const list = limits.get(l.budgetId) ?? [];
    list.push({ effectiveFrom: l.effectiveFrom, amount: l.amount });
    limits.set(l.budgetId, list);
  }
  return { rows, categories, limits };
}

function toDto(row: repo.BudgetRow, loaded: Loaded, current: BudgetPeriodView): BudgetDto {
  return {
    id: row.id,
    name: row.name,
    period: row.period,
    startDate: row.startDate,
    endDate: row.endDate,
    currency: row.currency as CurrencyCode,
    alertThreshold: row.alertThreshold,
    categories: loaded.categories.get(row.id) ?? [],
    archivedAt: row.archivedAt?.toISOString() ?? null,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    current,
  };
}

async function today(tx: AppTransaction, auth: AuthContext) {
  const me = await loadMe(tx, auth);
  return { me, today: todayIn(me.profile.timezone) };
}

async function buildDto(tx: AppTransaction, auth: AuthContext, row: repo.BudgetRow, date: string) {
  const loaded = await loadRelated(tx, auth.userId, [row]);
  const range = currentRange(scheduleOf(row), date);
  const days = await repo.spendingByDay(tx, auth.userId, row.id, range.start, range.end);
  return toDto(row, loaded, view(row, loaded.limits.get(row.id) ?? [], range, days, date));
}

/** Every budget with its current period, inside an existing transaction (also used by Overview). */
export async function budgetsWithProgress(
  tx: AppTransaction,
  userId: string,
  date: string,
  includeArchived: boolean,
): Promise<BudgetDto[]> {
  const rows = await repo.listBudgets(tx, userId, includeArchived);
  const loaded = await loadRelated(tx, userId, rows);
  const budgets: BudgetDto[] = [];
  for (const row of rows) {
    const range = currentRange(scheduleOf(row), date);
    const days = await repo.spendingByDay(tx, userId, row.id, range.start, range.end);
    budgets.push(toDto(row, loaded, view(row, loaded.limits.get(row.id) ?? [], range, days, date)));
  }
  return budgets;
}

export async function listBudgets(
  db: AppDatabase,
  auth: AuthContext,
  includeArchived: boolean,
): Promise<BudgetList> {
  return withUser(db, auth, async (tx) => {
    const { today: date } = await today(tx, auth);
    const budgets = await budgetsWithProgress(tx, auth.userId, date, includeArchived);
    const monthly = budgets.filter(
      (b) => !b.archivedAt && b.period === 'month' && b.current.state === 'current',
    );
    const sum = (pick: (b: BudgetDto) => string) =>
      monthly.reduce((total, b) => total.plus(pick(b)), dec('0'));
    return {
      budgets,
      today: date,
      monthly:
        monthly.length === 0
          ? null
          : {
              start: monthly[0]!.current.start,
              end: monthly[0]!.current.end,
              limit: toScale(sum((b) => b.current.limit)),
              spent: toScale(sum((b) => b.current.spent)),
              remaining: toScale(sum((b) => b.current.remaining)),
              count: monthly.length,
            },
    };
  });
}

async function requireBudget(tx: AppTransaction, userId: string, id: string) {
  const row = await repo.findBudget(tx, userId, id);
  if (!row) throw new AppError('NOT_FOUND', 'Budget not found.');
  return row;
}

export async function getBudget(
  db: AppDatabase,
  auth: AuthContext,
  id: string,
  date: string | undefined,
): Promise<BudgetDetail> {
  return withUser(db, auth, async (tx) => {
    const { today: now } = await today(tx, auth);
    const row = await requireBudget(tx, auth.userId, id);
    const schedule = scheduleOf(row);
    const loaded = await loadRelated(tx, auth.userId, [row]);
    const limits = loaded.limits.get(row.id) ?? [];

    const first = periodContaining(schedule, schedule.startDate);
    const current = currentRange(schedule, now);
    // Only periods from the first to the current one can be viewed.
    const asked = date ?? now;
    const selected =
      asked < first.start
        ? first
        : asked > current.end
          ? current
          : periodContaining(schedule, asked);
    const history = recentPeriods(schedule, current.start, HISTORY_LENGTH);

    const from = [selected.start, history[history.length - 1]?.start ?? current.start].sort()[0]!;
    const to = [selected.end, current.end].sort().at(-1)!;
    const days = await repo.spendingByDay(tx, auth.userId, row.id, from, to);

    const isCustom = schedule.period === 'custom';
    return {
      ...toDto(row, loaded, view(row, limits, current, days, now)),
      selected: view(row, limits, selected, days, now),
      previous:
        !isCustom && selected.start > first.start ? shiftPeriod(schedule, selected, -1) : null,
      next: !isCustom && selected.start < current.start ? shiftPeriod(schedule, selected, 1) : null,
      history: history.map((range) => view(row, limits, range, days, now)),
      limits: [...limits].reverse(),
    };
  });
}

/** Categories must be the user's own expense categories; archived ones only if already chosen. */
async function checkCategories(
  tx: AppTransaction,
  userId: string,
  ids: string[],
  alreadyChosen: string[] = [],
) {
  const found = await repo.findCategories(tx, userId, ids);
  if (found.length !== ids.length) fieldError('categoryIds', 'Choose from your own categories.');
  if (found.some((c) => c.kind !== 'expense')) {
    fieldError('categoryIds', 'Budgets track spending, so choose expense categories.');
  }
  if (found.some((c) => c.archivedAt && !alreadyChosen.includes(c.id))) {
    fieldError('categoryIds', 'One of these categories is archived. Restore it or choose another.');
  }
}

export async function createBudget(
  db: AppDatabase,
  auth: AuthContext,
  input: CreateBudgetInput,
): Promise<BudgetDto> {
  return withUser(db, auth, async (tx) => {
    const { me, today: now } = await today(tx, auth);
    await checkCategories(tx, auth.userId, input.categoryIds);

    // Recurring budgets start at the beginning of the period they begin in.
    const anchor = input.startDate ?? now;
    const startDate =
      input.period === 'custom'
        ? input.startDate!
        : input.period === 'week'
          ? startOfWeek(anchor, me.profile.weekStartsOn)
          : periodContaining({ period: input.period, startDate: anchor, endDate: null }, anchor)
              .start;

    const row = await withUniqueGuard(
      () =>
        repo.insertBudget(tx, {
          userId: auth.userId,
          name: input.name,
          period: input.period,
          startDate,
          endDate: input.period === 'custom' ? input.endDate! : null,
          currency: me.profile.baseCurrency,
          alertThreshold: input.alertThreshold,
        }),
      'name',
      DUPLICATE_NAME,
    );
    await repo.replaceCategories(tx, auth.userId, row.id, input.categoryIds);
    await repo.upsertLimit(tx, auth.userId, row.id, startDate, input.amount);
    return buildDto(tx, auth, row, now);
  });
}

export async function updateBudget(
  db: AppDatabase,
  auth: AuthContext,
  id: string,
  input: UpdateBudgetInput,
): Promise<BudgetDto> {
  return withUser(db, auth, async (tx) => {
    const { today: now } = await today(tx, auth);
    const existing = await requireBudget(tx, auth.userId, id);
    const isCustom = existing.period === 'custom';

    if ((input.startDate || input.endDate) && !isCustom) {
      fieldError('startDate', 'Only one-off budgets have dates you can change.');
    }
    const startDate = input.startDate ?? existing.startDate;
    const endDate = isCustom ? (input.endDate ?? existing.endDate) : null;
    if (endDate && endDate < startDate) fieldError('endDate', 'The end date is before the start.');

    const row = await withUniqueGuard(
      () =>
        repo.updateBudget(tx, auth.userId, id, input.version, {
          ...(input.name !== undefined && { name: input.name }),
          ...(input.alertThreshold !== undefined && { alertThreshold: input.alertThreshold }),
          ...(isCustom && { startDate, endDate }),
        }),
      'name',
      DUPLICATE_NAME,
    );
    if (!row)
      throw new AppError(
        'CONFLICT',
        'This budget changed since you opened it. Reload and try again.',
      );

    if (input.categoryIds) {
      const current = (await repo.categoriesFor(tx, auth.userId, [id])).map((c) => c.id);
      await checkCategories(tx, auth.userId, input.categoryIds, current);
      await repo.replaceCategories(tx, auth.userId, id, input.categoryIds);
    }
    if (isCustom && startDate !== existing.startDate) {
      await repo.moveOnlyLimit(tx, auth.userId, id, startDate);
    }
    if (input.amount) {
      // A new limit applies from the current period; earlier periods keep theirs.
      const from = isCustom ? startDate : currentRange(scheduleOf(row), now).start;
      await repo.upsertLimit(tx, auth.userId, id, from, input.amount);
    }
    return buildDto(tx, auth, row, now);
  });
}

export async function setArchived(
  db: AppDatabase,
  auth: AuthContext,
  id: string,
  version: number,
  archived: boolean,
): Promise<BudgetDto> {
  return withUser(db, auth, async (tx) => {
    const { today: now } = await today(tx, auth);
    const existing = await requireBudget(tx, auth.userId, id);
    if (Boolean(existing.archivedAt) === archived) {
      return buildDto(tx, auth, existing, now);
    }
    const row = await withUniqueGuard(
      () =>
        repo.updateBudget(tx, auth.userId, id, version, {
          archivedAt: archived ? new Date() : null,
        }),
      'name',
      DUPLICATE_NAME,
    );
    if (!row)
      throw new AppError(
        'CONFLICT',
        'This budget changed since you opened it. Reload and try again.',
      );
    return buildDto(tx, auth, row, now);
  });
}

export async function deleteBudget(db: AppDatabase, auth: AuthContext, id: string) {
  await withUser(db, auth, async (tx) => {
    const deleted = await repo.deleteBudget(tx, auth.userId, id);
    if (!deleted) throw new AppError('NOT_FOUND', 'Budget not found.');
  });
}
