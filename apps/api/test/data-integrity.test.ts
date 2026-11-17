import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { accountBalance, type LedgerEntry } from '@monvora/finance';
import type { AuthContext } from '../src/auth/types.js';
import { pgErrorCode } from '../src/http/errors.js';
import { withUser } from '../src/db/rls.js';
import {
  budgetCategories,
  budgetLimits,
  budgets,
  exchangeRateDays,
  exchangeRates,
  financialAccounts,
  transactionCategories,
  transactions,
  userProfiles,
} from '../src/db/schema/index.js';
import { createTestDb, type TestDb } from './helpers.js';
import { auditAccess } from '../src/db/audit.js';

let t: TestDb;
let alice: AuthContext;
let bob: AuthContext;

const asUser = <T>(who: AuthContext, fn: Parameters<typeof withUser<T>>[2]) =>
  withUser(t.db, who, fn);

async function errorCodeOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (err) {
    return pgErrorCode(err);
  }
  throw new Error('Expected the database to reject this write');
}

async function createUser(): Promise<AuthContext> {
  const userId = await t.createAuthUser();
  const ctx = { userId, email: null, isAnonymous: false };
  await asUser(ctx, (tx) => tx.insert(userProfiles).values({ id: userId }));
  return ctx;
}

async function createAccount(who: AuthContext, name: string, currency = 'IDR', opening = '0') {
  const [row] = await asUser(who, (tx) =>
    tx
      .insert(financialAccounts)
      .values({ userId: who.userId, name, kind: 'bank', currency, openingBalance: opening })
      .returning(),
  );
  return row!;
}

async function createCategory(who: AuthContext, name: string, kind: 'income' | 'expense') {
  const [row] = await asUser(who, (tx) =>
    tx.insert(transactionCategories).values({ userId: who.userId, name, kind }).returning(),
  );
  return row!;
}

const identityFx = (amount: string) => ({
  baseCurrency: 'IDR',
  baseAmount: amount,
  fxRate: '1',
  fxSource: 'identity' as const,
  fxRateDate: '2026-11-01',
});

beforeAll(async () => {
  t = await createTestDb();
});

afterAll(() => t.close());

beforeEach(async () => {
  alice = await createUser();
  bob = await createUser();
});

describe('row-level security', () => {
  it('hides other users’ accounts', async () => {
    await createAccount(alice, 'BCA Payroll');
    const visibleToBob = await asUser(bob, (tx) => tx.select().from(financialAccounts));
    expect(visibleToBob).toHaveLength(0);
  });

  it('silently ignores updates to rows the user does not own', async () => {
    const account = await createAccount(alice, 'BCA Payroll');
    const updated = await asUser(bob, (tx) =>
      tx
        .update(financialAccounts)
        .set({ name: 'Hijacked' })
        .where(eq(financialAccounts.id, account.id))
        .returning(),
    );
    expect(updated).toHaveLength(0);
  });

  it('refuses rows written on behalf of another user', async () => {
    const code = await errorCodeOf(
      asUser(bob, (tx) =>
        tx.insert(financialAccounts).values({
          userId: alice.userId,
          name: 'Planted',
          kind: 'cash',
          currency: 'IDR',
        }),
      ),
    );
    expect(code).toBe('42501');
  });

  it('shares ECB reference rates read-only; users can never write a rate', async () => {
    await t.db.insert(exchangeRates).values({
      baseCurrency: 'EUR',
      quoteCurrency: 'IDR',
      rate: '20163.71',
      rateDate: '2026-11-13',
      source: 'ecb',
    });
    const bobSees = await asUser(bob, (tx) => tx.select().from(exchangeRates));
    expect(bobSees.map((r) => [r.quoteCurrency, r.rate])).toEqual([['IDR', '20163.7100000000']]);

    const forged = await errorCodeOf(
      asUser(bob, (tx) =>
        tx.insert(exchangeRates).values({
          baseCurrency: 'EUR',
          quoteCurrency: 'USD',
          rate: '1',
          rateDate: '2026-11-13',
          source: 'ecb',
        }),
      ),
    );
    expect(forged).toBe('42501');
    const changed = await asUser(bob, (tx) =>
      tx.update(exchangeRates).set({ rate: '1' }).returning(),
    );
    expect(changed).toHaveLength(0);
    const cache = await asUser(bob, (tx) => tx.select().from(exchangeRateDays));
    expect(cache).toHaveLength(0);
  });

  it('refuses manual and non-ECB rates, even from the server', async () => {
    for (const values of [
      { baseCurrency: 'EUR', quoteCurrency: 'SGD', source: 'manual' as const },
      { baseCurrency: 'USD', quoteCurrency: 'IDR', source: 'ecb' as const },
    ]) {
      const code = await errorCodeOf(
        t.db.insert(exchangeRates).values({ ...values, rate: '1.5', rateDate: '2026-11-13' }),
      );
      expect(code).toBe('23514');
    }
    const account = await createAccount(alice, 'Wise USD', 'USD');
    const salary = await createCategory(alice, 'Salary', 'income');
    const manualTransaction = await errorCodeOf(
      asUser(alice, (tx) =>
        tx.insert(transactions).values({
          userId: alice.userId,
          type: 'income',
          accountId: account.id,
          amount: '100',
          currency: 'USD',
          categoryId: salary.id,
          occurredOn: '2026-11-13',
          baseCurrency: 'IDR',
          baseAmount: '1600000',
          fxRate: '16000',
          fxSource: 'manual',
          fxRateDate: '2026-11-13',
        }),
      ),
    );
    expect(manualTransaction).toBe('23514');
  });
});

describe('transaction integrity', () => {
  it('cannot attach a transaction to another user’s account', async () => {
    const aliceAccount = await createAccount(alice, 'BCA Payroll');
    const bobCategory = await createCategory(bob, 'Salary', 'income');
    const code = await errorCodeOf(
      asUser(bob, (tx) =>
        tx.insert(transactions).values({
          userId: bob.userId,
          type: 'income',
          accountId: aliceAccount.id,
          amount: '1000000',
          currency: 'IDR',
          categoryId: bobCategory.id,
          occurredOn: '2026-11-01',
          ...identityFx('1000000'),
        }),
      ),
    );
    expect(code).toBe('23503');
  });

  it('requires the transaction currency to match its account', async () => {
    const account = await createAccount(alice, 'BCA Payroll', 'IDR');
    const category = await createCategory(alice, 'Salary', 'income');
    const code = await errorCodeOf(
      asUser(alice, (tx) =>
        tx.insert(transactions).values({
          userId: alice.userId,
          type: 'income',
          accountId: account.id,
          amount: '100',
          currency: 'USD',
          categoryId: category.id,
          occurredOn: '2026-11-01',
          baseCurrency: 'IDR',
        }),
      ),
    );
    expect(code).toBe('23503');
  });

  it('rejects an income recorded under an expense category', async () => {
    const account = await createAccount(alice, 'BCA Payroll');
    const groceries = await createCategory(alice, 'Groceries', 'expense');
    const code = await errorCodeOf(
      asUser(alice, (tx) =>
        tx.insert(transactions).values({
          userId: alice.userId,
          type: 'income',
          accountId: account.id,
          amount: '50000',
          currency: 'IDR',
          categoryId: groceries.id,
          occurredOn: '2026-11-01',
          ...identityFx('50000'),
        }),
      ),
    );
    expect(code).toBe('23503');
  });

  it.each([
    ['zero amount', { amount: '0' }],
    ['negative amount', { amount: '-10' }],
  ])('rejects a %s', async (_label, override) => {
    const account = await createAccount(alice, 'Cash wallet');
    const category = await createCategory(alice, 'Food', 'expense');
    const code = await errorCodeOf(
      asUser(alice, (tx) =>
        tx.insert(transactions).values({
          userId: alice.userId,
          type: 'expense',
          accountId: account.id,
          currency: 'IDR',
          categoryId: category.id,
          occurredOn: '2026-11-01',
          baseCurrency: 'IDR',
          ...override,
        }),
      ),
    );
    expect(code).toBe('23514');
  });

  it('rejects a transfer to the same account and a transfer with a category', async () => {
    const bank = await createAccount(alice, 'BCA Payroll');
    const wallet = await createAccount(alice, 'GoPay');
    const category = await createCategory(alice, 'Food', 'expense');
    const transfer = {
      userId: alice.userId,
      type: 'transfer' as const,
      accountId: bank.id,
      amount: '100000',
      currency: 'IDR',
      counterAmount: '100000',
      counterCurrency: 'IDR',
      occurredOn: '2026-11-01',
      ...identityFx('100000'),
    };

    const sameAccount = await errorCodeOf(
      asUser(alice, (tx) =>
        tx.insert(transactions).values({ ...transfer, counterAccountId: bank.id }),
      ),
    );
    expect(sameAccount).toBe('23514');

    const withCategory = await errorCodeOf(
      asUser(alice, (tx) =>
        tx
          .insert(transactions)
          .values({ ...transfer, counterAccountId: wallet.id, categoryId: category.id }),
      ),
    );
    expect(withCategory).toBe('23514');
  });

  it('rejects an incomplete conversion snapshot', async () => {
    const account = await createAccount(alice, 'BCA Payroll');
    const category = await createCategory(alice, 'Salary', 'income');
    const code = await errorCodeOf(
      asUser(alice, (tx) =>
        tx.insert(transactions).values({
          userId: alice.userId,
          type: 'income',
          accountId: account.id,
          amount: '100',
          currency: 'IDR',
          categoryId: category.id,
          occurredOn: '2026-11-01',
          baseCurrency: 'IDR',
          baseAmount: '100', // rate, source and date missing
        }),
      ),
    );
    expect(code).toBe('23514');
  });

  it('blocks deleting an account that still has transactions', async () => {
    const account = await createAccount(alice, 'BCA Payroll');
    const category = await createCategory(alice, 'Salary', 'income');
    await asUser(alice, (tx) =>
      tx.insert(transactions).values({
        userId: alice.userId,
        type: 'income',
        accountId: account.id,
        amount: '100',
        currency: 'IDR',
        categoryId: category.id,
        occurredOn: '2026-11-01',
        ...identityFx('100'),
      }),
    );
    const code = await errorCodeOf(
      asUser(alice, (tx) =>
        tx.delete(financialAccounts).where(eq(financialAccounts.id, account.id)),
      ),
    );
    expect(code).toBe('23503');
  });

  it('removes all of a user’s data when their auth account is deleted', async () => {
    const account = await createAccount(alice, 'BCA Payroll');
    const category = await createCategory(alice, 'Salary', 'income');
    await asUser(alice, (tx) =>
      tx.insert(transactions).values({
        userId: alice.userId,
        type: 'income',
        accountId: account.id,
        amount: '100',
        currency: 'IDR',
        categoryId: category.id,
        occurredOn: '2026-11-01',
        ...identityFx('100'),
      }),
    );
    await t.client.query('delete from auth.users where id = $1', [alice.userId]);
    const { rows } = await t.client.query<{ n: number }>(
      'select count(*)::int as n from app.transactions where user_id = $1',
      [alice.userId],
    );
    expect(rows[0]?.n).toBe(0);
  });
});

describe('balances computed in SQL match the reference rule', () => {
  it('agrees with @monvora/finance for income, expenses and transfers', async () => {
    const bank = await createAccount(alice, 'BCA Payroll', 'IDR', '1500000.25');
    const wallet = await createAccount(alice, 'GoPay', 'IDR', '0');
    const salary = await createCategory(alice, 'Salary', 'income');
    const food = await createCategory(alice, 'Food', 'expense');

    const entries: LedgerEntry[] = [
      { type: 'income', accountId: bank.id, amount: '8500000' },
      { type: 'expense', accountId: bank.id, amount: '0.1' },
      { type: 'expense', accountId: bank.id, amount: '0.2' },
      { type: 'expense', accountId: wallet.id, amount: '57500' },
      {
        type: 'transfer',
        accountId: bank.id,
        amount: '750000',
        counterAccountId: wallet.id,
        counterAmount: '750000',
      },
    ];

    await asUser(alice, async (tx) => {
      for (const e of entries) {
        await tx.insert(transactions).values({
          userId: alice.userId,
          type: e.type,
          accountId: e.accountId,
          amount: e.amount,
          currency: 'IDR',
          categoryId: e.type === 'income' ? salary.id : e.type === 'expense' ? food.id : null,
          counterAccountId: e.counterAccountId ?? null,
          counterAmount: e.counterAmount ?? null,
          counterCurrency: e.type === 'transfer' ? 'IDR' : null,
          occurredOn: '2026-11-01',
          ...identityFx(e.amount),
        });
      }
    });

    const balanceSql = `
      select a.opening_balance
        + coalesce(sum(case when t.type = 'income' and t.account_id = a.id then t.amount end), 0)
        - coalesce(sum(case when t.type in ('expense','transfer') and t.account_id = a.id then t.amount end), 0)
        + coalesce(sum(case when t.type = 'transfer' and t.counter_account_id = a.id then t.counter_amount end), 0)
        as balance
      from app.financial_accounts a
      left join app.transactions t on t.account_id = a.id or t.counter_account_id = a.id
      where a.id = $1
      group by a.id`;

    for (const account of [bank, wallet]) {
      const { rows } = await t.client.query<{ balance: string }>(balanceSql, [account.id]);
      expect(rows[0]?.balance).toBe(accountBalance(account.id, account.openingBalance, entries));
    }
  });
});

describe('budgets', () => {
  async function createBudget(who: AuthContext, values: Partial<typeof budgets.$inferInsert> = {}) {
    const [row] = await asUser(who, (tx) =>
      tx
        .insert(budgets)
        .values({
          userId: who.userId,
          name: 'Food',
          period: 'month',
          startDate: '2026-11-01',
          currency: 'IDR',
          ...values,
        })
        .returning(),
    );
    return row!;
  }

  it('keeps budgets, their categories and limits private', async () => {
    const budget = await createBudget(alice);
    const food = await createCategory(alice, 'Food', 'expense');
    await asUser(alice, async (tx) => {
      await tx
        .insert(budgetCategories)
        .values({ budgetId: budget.id, userId: alice.userId, categoryId: food.id });
      await tx.insert(budgetLimits).values({
        budgetId: budget.id,
        userId: alice.userId,
        effectiveFrom: '2026-11-01',
        amount: '1000',
      });
    });
    for (const table of [budgets, budgetCategories, budgetLimits]) {
      expect(await asUser(bob, (tx) => tx.select().from(table))).toHaveLength(0);
      expect(await asUser(alice, (tx) => tx.select().from(table))).toHaveLength(1);
    }
  });

  it('refuses another user’s category, income categories, and foreign rows', async () => {
    const mine = await createBudget(bob);
    const alicesFood = await createCategory(alice, 'Food', 'expense');
    const salary = await createCategory(bob, 'Salary', 'income');
    expect(
      await errorCodeOf(
        asUser(bob, (tx) =>
          tx
            .insert(budgetCategories)
            .values({ budgetId: mine.id, userId: bob.userId, categoryId: alicesFood.id }),
        ),
      ),
    ).toBe('23503');
    expect(
      await errorCodeOf(
        asUser(bob, (tx) =>
          tx
            .insert(budgetCategories)
            .values({ budgetId: mine.id, userId: bob.userId, categoryId: salary.id }),
        ),
      ),
    ).toBe('23503');
    const theirs = await createBudget(alice);
    expect(
      await errorCodeOf(
        asUser(bob, (tx) =>
          tx.insert(budgetLimits).values({
            budgetId: theirs.id,
            userId: alice.userId,
            effectiveFrom: '2026-11-01',
            amount: '1',
          }),
        ),
      ),
    ).toBe('42501');
  });

  it('checks ranges, thresholds and limits', async () => {
    expect(await errorCodeOf(createBudget(alice, { period: 'custom' }))).toBe('23514');
    expect(
      await errorCodeOf(
        createBudget(alice, { name: 'Trip', period: 'custom', endDate: '2026-10-01' }),
      ),
    ).toBe('23514');
    expect(
      await errorCodeOf(
        createBudget(alice, { name: 'Weekly', period: 'week', endDate: '2026-12-01' }),
      ),
    ).toBe('23514');
    expect(await errorCodeOf(createBudget(alice, { name: 'Loose', alertThreshold: 30 }))).toBe(
      '23514',
    );
    const budget = await createBudget(alice);
    expect(
      await errorCodeOf(
        asUser(alice, (tx) =>
          tx.insert(budgetLimits).values({
            budgetId: budget.id,
            userId: alice.userId,
            effectiveFrom: '2026-11-01',
            amount: '0',
          }),
        ),
      ),
    ).toBe('23514');
  });

  it('blocks deleting a category a budget uses, and cleans up with the budget', async () => {
    const budget = await createBudget(alice);
    const food = await createCategory(alice, 'Food', 'expense');
    await asUser(alice, (tx) =>
      tx
        .insert(budgetCategories)
        .values({ budgetId: budget.id, userId: alice.userId, categoryId: food.id }),
    );
    expect(
      await errorCodeOf(
        asUser(alice, (tx) =>
          tx.delete(transactionCategories).where(eq(transactionCategories.id, food.id)),
        ),
      ),
    ).toBe('23503');
    await asUser(alice, (tx) => tx.delete(budgets).where(eq(budgets.id, budget.id)));
    expect(await asUser(alice, (tx) => tx.select().from(budgetCategories))).toHaveLength(0);
  });
});

describe('schema guard', () => {
  it('has row-level security on every table in the app schema', async () => {
    const { rows } = await t.client.query<{ relname: string; relrowsecurity: boolean }>(
      `select c.relname, c.relrowsecurity from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'app' and c.relkind = 'r'`,
    );
    expect(rows.length).toBeGreaterThanOrEqual(8);
    expect(rows.filter((r) => !r.relrowsecurity).map((r) => r.relname)).toEqual([]);
  });

  it('passes the access-control audit (the same checks npm run db:audit runs on Supabase)', async () => {
    const checks = await auditAccess(
      async (text) => (await t.client.query<Record<string, unknown>>(text)).rows,
    );
    expect(checks.map((c) => c.name)).toEqual([
      'Row-level security on every app table',
      'Owner-only policy on every user table',
      'Server-only tables have no user policies',
      'Reference tables are read-only for users',
      'The anon role has no access to app',
      'No SECURITY DEFINER functions in app',
    ]);
    expect(checks.filter((c) => !c.ok)).toEqual([]);
  });

  it('the audit notices a missing owner policy', async () => {
    await t.client.exec(
      'create table app.audit_probe (id int); alter table app.audit_probe enable row level security;',
    );
    try {
      const checks = await auditAccess(
        async (text) => (await t.client.query<Record<string, unknown>>(text)).rows,
      );
      expect(checks.find((c) => c.name === 'Owner-only policy on every user table')).toMatchObject({
        ok: false,
        detail: 'audit_probe: no owner policy',
      });
    } finally {
      await t.client.exec('drop table app.audit_probe;');
    }
  });
});
