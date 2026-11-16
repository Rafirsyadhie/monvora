import {
  todayIn,
  type ContributionDto,
  type ContributionInput,
  type CreateGoalInput,
  type CurrencyCode,
  type EarmarkSummary,
  type GoalDetail,
  type GoalDto,
  type GoalList,
  type UpdateGoalInput,
} from '@monvora/shared';
import { dec, goalProgress, toScale } from '@monvora/finance';
import type { AuthContext } from '../../auth/types.js';
import type { AppDatabase, AppTransaction } from '../../db/client.js';
import { withUser } from '../../db/rls.js';
import { withUniqueGuard } from '../../http/db-errors.js';
import { AppError } from '../../http/errors.js';
import * as accountsRepo from '../accounts/accounts.repository.js';
import { toAccountDto, withBaseValues } from '../accounts/accounts.service.js';
import type { RateService } from '../exchange-rates/rates.service.js';
import { loadMe } from '../me/me.service.js';
import * as repo from './goals.repository.js';

const DUPLICATE_NAME = 'You already have a goal with this name.';

function fieldError(path: string, message: string): never {
  throw new AppError('VALIDATION_ERROR', message, [{ path, message }]);
}

export function toGoalDto(g: repo.GoalWithTotals, today: string): GoalDto {
  const p = goalProgress({
    target: g.targetAmount,
    allocated: g.allocated,
    targetDate: g.targetDate,
    today,
  });
  return {
    id: g.id,
    name: g.name,
    targetAmount: g.targetAmount,
    currency: g.currency as CurrencyCode,
    targetDate: g.targetDate,
    notes: g.notes,
    allocated: g.allocated,
    remaining: p.remaining,
    progress: p.progress,
    monthsLeft: p.monthsLeft,
    monthlyNeeded: p.monthlyNeeded,
    overdue: p.overdue,
    status: g.archivedAt ? 'archived' : p.achieved ? 'achieved' : 'active',
    achievedAt: g.achievedAt?.toISOString() ?? null,
    archivedAt: g.archivedAt?.toISOString() ?? null,
    contributionCount: g.contributionCount,
    version: g.version,
    createdAt: g.createdAt.toISOString(),
  };
}

const toContributionDto = (c: repo.ContributionRow): ContributionDto => ({
  id: c.id,
  amount: c.amount,
  contributedOn: c.contributedOn,
  note: c.note,
  createdAt: c.createdAt.toISOString(),
});

async function context(tx: AppTransaction, auth: AuthContext) {
  const me = await loadMe(tx, auth);
  return { base: me.profile.baseCurrency as CurrencyCode, today: todayIn(me.profile.timezone) };
}

/**
 * Earmarked money is part of the assets the user already holds: compare it
 * with those assets, never add it to them.
 */
export async function earmarkSummary(
  rates: RateService,
  base: CurrencyCode,
  today: string,
  rawAccounts: ReturnType<typeof toAccountDto>[],
  goals: GoalDto[],
): Promise<EarmarkSummary> {
  const { accounts } = await withBaseValues(rates, base, today, rawAccounts);
  const available = accounts
    .filter(
      (a) => a.class === 'asset' && !a.archivedAt && a.includeInNetWorth && a.baseBalance !== null,
    )
    .reduce((sum, a) => sum.plus(a.baseBalance!), dec('0'));
  const allocated = goals
    .filter((g) => g.status !== 'archived')
    .reduce((sum, g) => sum.plus(g.allocated), dec('0'));
  const free = available.minus(allocated);
  return {
    currency: base,
    allocated: toScale(allocated),
    available: toScale(available),
    free: toScale(free),
    overAllocated: free.lessThan(0),
  };
}

export async function listGoals(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  includeArchived: boolean,
): Promise<GoalList> {
  const { goals, base, today, accounts } = await withUser(db, auth, async (tx) => {
    const { base, today } = await context(tx, auth);
    const rows = await repo.listGoals(tx, auth.userId, includeArchived);
    const accounts = (
      await accountsRepo.listAccounts(tx, auth.userId, { includeArchived: false })
    ).map(toAccountDto);
    return { goals: rows.map((g) => toGoalDto(g, today)), base, today, accounts };
  });
  const remaining = goals
    .filter((g) => g.status === 'active')
    .reduce((sum, g) => sum.plus(g.remaining), dec('0'));
  return {
    goals,
    earmarks: await earmarkSummary(rates, base, today, accounts, goals),
    remaining: toScale(remaining),
  };
}

async function requireGoal(tx: AppTransaction, userId: string, id: string) {
  const goal = await repo.findGoal(tx, userId, id);
  if (!goal) throw new AppError('NOT_FOUND', 'Goal not found.');
  return goal;
}

async function detail(
  tx: AppTransaction,
  auth: AuthContext,
  id: string,
  today: string,
): Promise<GoalDetail> {
  const goal = await requireGoal(tx, auth.userId, id);
  const contributions = await repo.contributionsFor(tx, auth.userId, id);
  return { ...toGoalDto(goal, today), contributions: contributions.map(toContributionDto) };
}

/** Keeps `achieved_at` in step with what's set aside (set when reached, cleared below target). */
async function syncAchieved(tx: AppTransaction, userId: string, id: string) {
  const goal = await requireGoal(tx, userId, id);
  const reached = dec(goal.allocated).greaterThanOrEqualTo(goal.targetAmount);
  if (reached && !goal.achievedAt) await repo.setAchievedAt(tx, id, new Date());
  if (!reached && goal.achievedAt) await repo.setAchievedAt(tx, id, null);
}

export async function getGoal(db: AppDatabase, auth: AuthContext, id: string): Promise<GoalDetail> {
  return withUser(db, auth, async (tx) => detail(tx, auth, id, (await context(tx, auth)).today));
}

export async function createGoal(
  db: AppDatabase,
  auth: AuthContext,
  input: CreateGoalInput,
): Promise<GoalDetail> {
  return withUser(db, auth, async (tx) => {
    const { base, today } = await context(tx, auth);
    const goal = await withUniqueGuard(
      () =>
        repo.insertGoal(tx, {
          userId: auth.userId,
          name: input.name,
          targetAmount: input.targetAmount,
          currency: base,
          targetDate: input.targetDate ?? null,
          notes: input.notes ?? null,
        }),
      'name',
      DUPLICATE_NAME,
    );
    if (input.initialAmount) {
      await repo.insertContribution(tx, {
        userId: auth.userId,
        goalId: goal.id,
        amount: input.initialAmount,
        contributedOn: today,
        note: 'Starting amount',
      });
      await syncAchieved(tx, auth.userId, goal.id);
    }
    return detail(tx, auth, goal.id, today);
  });
}

export async function updateGoal(
  db: AppDatabase,
  auth: AuthContext,
  id: string,
  input: UpdateGoalInput,
): Promise<GoalDetail> {
  const { version, ...fields } = input;
  return withUser(db, auth, async (tx) => {
    const { today } = await context(tx, auth);
    await requireGoal(tx, auth.userId, id);
    const updated = await withUniqueGuard(
      () =>
        repo.updateGoal(tx, auth.userId, id, version, {
          ...(fields.name !== undefined && { name: fields.name }),
          ...(fields.targetAmount !== undefined && { targetAmount: fields.targetAmount }),
          ...(fields.targetDate !== undefined && { targetDate: fields.targetDate }),
          ...(fields.notes !== undefined && { notes: fields.notes }),
        }),
      'name',
      DUPLICATE_NAME,
    );
    if (!updated)
      throw new AppError(
        'CONFLICT',
        'This goal changed since you opened it. Reload and try again.',
      );
    await syncAchieved(tx, auth.userId, id);
    return detail(tx, auth, id, today);
  });
}

export async function setArchived(
  db: AppDatabase,
  auth: AuthContext,
  id: string,
  version: number,
  archived: boolean,
): Promise<GoalDetail> {
  return withUser(db, auth, async (tx) => {
    const { today } = await context(tx, auth);
    const goal = await requireGoal(tx, auth.userId, id);
    if (Boolean(goal.archivedAt) !== archived) {
      const updated = await withUniqueGuard(
        () =>
          repo.updateGoal(tx, auth.userId, id, version, {
            archivedAt: archived ? new Date() : null,
          }),
        'name',
        DUPLICATE_NAME,
      );
      if (!updated)
        throw new AppError(
          'CONFLICT',
          'This goal changed since you opened it. Reload and try again.',
        );
    }
    return detail(tx, auth, id, today);
  });
}

export async function deleteGoal(db: AppDatabase, auth: AuthContext, id: string) {
  await withUser(db, auth, async (tx) => {
    if (!(await repo.deleteGoal(tx, auth.userId, id)))
      throw new AppError('NOT_FOUND', 'Goal not found.');
  });
}

/** Sets money aside or takes it back; never below zero, never touching an account. */
export async function contribute(
  db: AppDatabase,
  auth: AuthContext,
  id: string,
  input: ContributionInput,
): Promise<GoalDetail> {
  return withUser(db, auth, async (tx) => {
    const { today } = await context(tx, auth);
    if (!(await repo.lockGoal(tx, auth.userId, id)))
      throw new AppError('NOT_FOUND', 'Goal not found.');
    const goal = await requireGoal(tx, auth.userId, id);
    if (goal.archivedAt)
      fieldError('amount', 'This goal is archived. Restore it to change what’s set aside.');
    if (input.kind === 'withdraw' && dec(input.amount).greaterThan(goal.allocated)) {
      fieldError('amount', 'That’s more than is set aside for this goal.');
    }
    await repo.insertContribution(tx, {
      userId: auth.userId,
      goalId: id,
      amount: input.kind === 'add' ? input.amount : toScale(dec(input.amount).negated()),
      contributedOn: input.contributedOn,
      note: input.note || null,
    });
    await syncAchieved(tx, auth.userId, id);
    return detail(tx, auth, id, today);
  });
}

/** Undoes one entry, unless that would leave less than zero set aside. */
export async function deleteContribution(
  db: AppDatabase,
  auth: AuthContext,
  contributionId: string,
): Promise<GoalDetail> {
  return withUser(db, auth, async (tx) => {
    const { today } = await context(tx, auth);
    const entry = await repo.findContribution(tx, auth.userId, contributionId);
    if (!entry) throw new AppError('NOT_FOUND', 'Entry not found.');
    await repo.lockGoal(tx, auth.userId, entry.goalId);
    const goal = await requireGoal(tx, auth.userId, entry.goalId);
    if (dec(goal.allocated).minus(entry.amount).lessThan(0)) {
      throw new AppError(
        'CONFLICT',
        'Removing this would leave less than nothing set aside. Remove the later withdrawal first.',
      );
    }
    await repo.deleteContribution(tx, auth.userId, contributionId);
    await syncAchieved(tx, auth.userId, entry.goalId);
    return detail(tx, auth, entry.goalId, today);
  });
}
