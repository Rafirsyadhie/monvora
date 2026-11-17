import { todayIn, type MeResponse } from '@monvora/shared';
import type { AuthContext } from '../../auth/types.js';
import type { AppDatabase } from '../../db/client.js';
import { withUser } from '../../db/rls.js';
import { AppError, pgErrorCode } from '../../http/errors.js';
import type { Logger } from '../../http/logger.js';
import { createAccount } from '../accounts/accounts.service.js';
import { createBudget } from '../budgets/budgets.service.js';
import { recordPayment, saveTerms } from '../debts/debts.service.js';
import type { RateService } from '../exchange-rates/rates.service.js';
import { contribute, createGoal } from '../goals/goals.service.js';
import { insertTransactions } from '../imports/imports.repository.js';
import { getMe } from '../me/me.service.js';
import { createAsset } from '../networth/networth.service.js';
import { completeOnboarding } from '../onboarding/onboarding.service.js';
import { createRule } from '../recurring/recurring.service.js';
import { conversionFor } from '../transactions/transactions.service.js';
import {
  buildDemoPlan,
  DEMO_ACCOUNTS,
  LOAN_RATE_PERCENT,
  type DemoAccountKey,
  type DemoPlan,
} from './demo-plan.js';
import * as repo from './demo.repository.js';
import { hitWindow } from '../rate-limits/rate-limits.js';

/** Demos are deleted by the daily job once they're this old. */
export const DEMO_LIFETIME_HOURS = 24;
/** At most this many demos exist at once; beyond that, new ones wait. */
export const DEMO_CAPACITY = 200;
/** New demos per network per hour, so one visitor can't use up the capacity. */
export const DEMO_PER_NETWORK_PER_HOUR = 5;
const DEMO_TIMEZONE = 'Asia/Jakarta';
const CLEANUP_BATCH = 500;

const money = (amount: number) => String(amount);

function requireAnonymous(auth: AuthContext) {
  if (!auth.isAnonymous) {
    throw new AppError('FORBIDDEN', 'The demo is for demo sessions only. You’re signed in.');
  }
}

/**
 * Sets up the demo for an anonymous session: a profile, six months of example
 * records and finished onboarding, in one transaction (all or nothing). The
 * records go through the same services as real use, nested as savepoints, so
 * balances, debt payments and recurring posts follow the app's own rules.
 * Calling it again returns the existing demo.
 */
export async function startDemo(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  client: { network: string; perHour?: number },
): Promise<{ me: MeResponse; created: boolean }> {
  requireAnonymous(auth);
  const current = await getMe(db, auth);
  if (current.profile.onboardingCompletedAt) return { me: current, created: false };
  if ((await repo.countDemoProfiles(db)) > DEMO_CAPACITY) {
    throw new AppError('SERVICE_UNAVAILABLE', 'The demo is busy right now. Try again in a while.');
  }
  const window = await hitWindow(db, {
    bucket: 'demo',
    subject: client.network,
    limit: client.perHour ?? DEMO_PER_NETWORK_PER_HOUR,
    windowMs: 3_600_000,
  });
  if (!window.allowed) {
    throw new AppError(
      'RATE_LIMITED',
      'Several demos were started from your network in the last hour. Try again later.',
      { retryAfter: window.retryAfter },
    );
  }

  const created = await db.transaction(async (outer) => {
    const scoped = outer as unknown as AppDatabase;
    const locked = await withUser(scoped, auth, (tx) => repo.lockProfile(tx, auth.userId));
    if (locked?.onboardingCompletedAt) return false;
    await seed(scoped, rates, auth, buildDemoPlan(todayIn(DEMO_TIMEZONE)));
    return true;
  });
  return { me: await getMe(db, auth), created };
}

async function seed(db: AppDatabase, rates: RateService, auth: AuthContext, plan: DemoPlan) {
  const ids = {} as Record<DemoAccountKey, string>;
  const [bank, ...others] = DEMO_ACCOUNTS;
  const opening = (a: (typeof DEMO_ACCOUNTS)[number]) => ({
    name: a.name,
    kind: a.kind,
    openingBalance: money(a.openingBalance),
    openingDate: plan.start,
  });

  const onboarded = await completeOnboarding(db, auth, {
    displayName: 'Demo',
    baseCurrency: 'IDR',
    numberLocale: 'en-ID',
    timezone: DEMO_TIMEZONE,
    weekStartsOn: 1,
    financialGoals: ['track_spending', 'plan_budget', 'save_for_goal'],
    firstAccount: opening(bank!),
  });
  ids.bank = onboarded.accountId;
  for (const account of others) {
    ids[account.key] = (await createAccount(db, rates, auth, opening(account))).id;
  }

  const categories = await withUser(db, auth, (tx) => repo.categoryIdsByKey(tx, auth.userId));
  const category = (key: string | undefined) => {
    const id = key ? categories.get(key) : undefined;
    if (!id) throw new Error(`Demo category missing: ${key}`);
    return id;
  };

  // Everyday transactions in bulk; everything is in the base currency.
  await withUser(db, auth, (tx) =>
    insertTransactions(
      tx,
      plan.entries.map((e) => ({
        userId: auth.userId,
        type: e.type,
        accountId: ids[e.account],
        amount: money(e.amount),
        currency: 'IDR',
        occurredOn: e.date,
        description: e.description,
        baseCurrency: 'IDR',
        ...conversionFor(money(e.amount), 'IDR', 'IDR', e.date, null),
        ...(e.type === 'transfer'
          ? {
              counterAccountId: ids[e.counter!],
              counterAmount: money(e.amount),
              counterCurrency: 'IDR',
            }
          : { categoryId: category(e.category) }),
      })),
    ),
  );

  // Recurring rules post their dates up to today themselves.
  for (const rule of plan.rules) {
    const schedule = {
      frequency: 'monthly' as const,
      interval: 1,
      startDate: rule.startDate,
      confirmFirst: rule.confirmFirst,
      amount: money(rule.amount),
      description: rule.description,
      accountId: ids[rule.account],
    };
    await createRule(
      db,
      rates,
      auth,
      rule.type === 'transfer'
        ? { ...schedule, type: 'transfer', counterAccountId: ids[rule.counter!] }
        : { ...schedule, type: rule.type, categoryId: category(rule.category) },
    );
  }

  await saveTerms(db, auth, ids.card, {
    interestRate: '26.5',
    minimumPayment: '500000',
    dueDay: 20,
  });
  await saveTerms(db, auth, ids.loan, {
    interestRate: String(LOAN_RATE_PERCENT),
    minimumPayment: '1100000',
    dueDay: 15,
    originalAmount: '18000000',
    notes: 'Example loan in the demo.',
  });
  for (const p of plan.payments) {
    await recordPayment(db, rates, auth, ids[p.debt], {
      fromAccountId: ids.bank,
      total: money(p.total),
      ...(p.interest > 0 && { interest: money(p.interest) }),
      paidOn: p.date,
    });
  }

  for (const b of plan.budgets) {
    await createBudget(db, auth, {
      name: b.name,
      period: 'month',
      startDate: plan.start,
      categoryIds: b.categories.map(category),
      amount: money(b.amount),
      alertThreshold: 80,
    });
  }
  for (const g of plan.goals) {
    const goal = await createGoal(db, auth, {
      name: g.name,
      targetAmount: money(g.target),
      targetDate: g.targetDate,
    });
    for (const c of g.contributions) {
      await contribute(db, auth, goal.id, {
        kind: 'add',
        amount: money(c.amount),
        contributedOn: c.date,
      });
    }
  }
  await createAsset(db, rates, auth, {
    name: 'Motorbike',
    category: 'vehicle',
    value: '17000000',
    valuedOn: plan.start,
    includeInNetWorth: true,
  });
}

/**
 * Removes an anonymous user and, through the cascade, all their records. If
 * the server's database role may not delete from `auth.users`, the demo's
 * Monvora records are removed instead and the empty auth user stays behind.
 */
async function removeAnonymous(
  db: AppDatabase,
  logger: Logger | undefined,
  byAuth: () => Promise<number>,
  byProfile: () => Promise<number>,
): Promise<number> {
  try {
    return (await byAuth()) + (await byProfile());
  } catch (error) {
    if (pgErrorCode(error) !== '42501') throw error;
    logger?.error('Not allowed to delete demo auth users; removing their records only');
    return byProfile();
  }
}

/** "Leave the demo": delete it now instead of waiting for the daily job. */
export async function endDemo(db: AppDatabase, auth: AuthContext, logger?: Logger) {
  requireAnonymous(auth);
  await removeAnonymous(
    db,
    logger,
    () => repo.deleteAnonymousUser(db, auth.userId),
    () => repo.deleteDemoProfiles(db, { userId: auth.userId }),
  );
}

/** Daily job: delete demos older than their lifetime. Returns how many went. */
export async function deleteExpiredDemos(
  db: AppDatabase,
  logger?: Logger,
  now: Date = new Date(),
): Promise<number> {
  const cutoff = new Date(now.getTime() - DEMO_LIFETIME_HOURS * 3_600_000);
  return removeAnonymous(
    db,
    logger,
    () => repo.deleteAnonymousUsers(db, cutoff, CLEANUP_BATCH),
    () => repo.deleteDemoProfiles(db, { cutoff }),
  );
}
