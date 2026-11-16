import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { payoffEstimate } from '@monvora/finance';
import type {
  AccountDto,
  DebtDetail,
  DebtList,
  OverviewDto,
  TransactionList,
} from '@monvora/shared';
import { createTestContext, type TestContext } from './context.js';

let ctx: TestContext;
beforeAll(async () => {
  // Monday 16 November 2026, noon in Jakarta.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-16T05:00:00Z'));
  ctx = await createTestContext();
});
afterAll(async () => {
  await ctx.close();
  vi.useRealTimers();
});

type Api = ReturnType<TestContext['as']>;

async function account(api: Api, body: Record<string, unknown>): Promise<AccountDto> {
  const res = await api.post('/api/accounts', body);
  if (res.status !== 201) throw new Error(JSON.stringify(res.body));
  return res.body.data;
}

const loanTerms = {
  lender: 'Bank Mandiri',
  interestRate: '12',
  minimumPayment: '1000000',
  dueDay: 25,
  originalAmount: '24000000',
  startDate: '2026-01-25',
};

async function withLoan() {
  const user = await ctx.onboardedUser();
  const loan = await account(user.api, {
    name: 'KTA loan',
    kind: 'loan',
    openingBalance: '-20000000',
  });
  const card = await account(user.api, {
    name: 'BNI Visa',
    kind: 'credit_card',
    openingBalance: '-5000000',
  });
  const saved = await user.api.put(`/api/debts/${loan.id}/terms`, loanTerms);
  expect(saved.status).toBe(200);
  return { ...user, loan, card };
}

describe('debts', () => {
  it('lists liabilities with progress, next due date and payoff at the minimum', async () => {
    const { api, loan, card } = await withLoan();
    const list = (await api.get('/api/debts')).body.data as DebtList;
    expect(list).toMatchObject({
      totalOutstanding: '25000000.0000',
      totalMinimum: '1000000.0000',
      currency: 'IDR',
    });

    const expected = payoffEstimate({
      balance: '20000000.0000',
      annualRate: '12',
      payment: '1000000',
    });
    if (expected.months === null) throw new Error('expected a payoff');
    const loanRow = list.debts.find((d) => d.accountId === loan.id)!;
    expect(loanRow).toMatchObject({
      name: 'KTA loan',
      kind: 'loan',
      outstanding: '20000000.0000',
      baseOutstanding: '20000000.0000',
      repaid: '4000000.0000',
      nextDueDate: '2026-11-25',
      terms: {
        lender: 'Bank Mandiri',
        interestRate: '12.0000',
        minimumPayment: '1000000.0000',
        dueDay: 25,
        version: 1,
      },
      payoff: {
        months: expected.months,
        totalInterest: expected.totalInterest,
        payment: '1000000.0000',
      },
    });
    expect(loanRow.progress).toBeCloseTo(4 / 24);
    expect(expected.months).toBe(23);
    // 23 payments from 25 Nov 2026: the last falls in Sep 2028.
    expect(loanRow.payoff).toMatchObject({ payoffDate: '2028-09-25' });

    const cardRow = list.debts.find((d) => d.accountId === card.id)!;
    expect(cardRow).toMatchObject({
      terms: null,
      repaid: null,
      progress: null,
      nextDueDate: null,
      payoff: null,
    });
  });

  it('saves terms with validation and optimistic locking', async () => {
    const { api, loan, accountId } = await withLoan();
    expect(
      (await api.put(`/api/debts/${loan.id}/terms`, { ...loanTerms, lender: 'Mandiri' })).status,
    ).toBe(400);
    expect(
      (await api.put(`/api/debts/${loan.id}/terms`, { ...loanTerms, version: 9 })).status,
    ).toBe(409);
    const updated = await api.put(`/api/debts/${loan.id}/terms`, {
      ...loanTerms,
      minimumPayment: '1500000',
      version: 1,
    });
    expect(updated.body.data).toMatchObject({ minimumPayment: '1500000.0000', version: 2 });

    for (const bad of [
      { interestRate: '-1' },
      { interestRate: '1000' },
      { interestRate: '1.23456' },
      { dueDay: 32 },
      { minimumPayment: '0' },
      { lender: 'x'.repeat(81) },
    ]) {
      const res = await api.put(`/api/debts/${loan.id}/terms`, {
        ...loanTerms,
        ...bad,
        version: 2,
      });
      expect(res.status, JSON.stringify(bad)).toBe(400);
    }

    // A bank account isn't a debt.
    expect((await api.put(`/api/debts/${accountId}/terms`, loanTerms)).status).toBe(404);

    expect((await api.delete(`/api/debts/${loan.id}/terms`)).status).toBe(204);
    expect((await api.delete(`/api/debts/${loan.id}/terms`)).status).toBe(404);
    const fresh = await api.put(`/api/debts/${loan.id}/terms`, loanTerms);
    expect(fresh.body.data.version).toBe(1);
  });

  it('records a payment as a transfer plus interest and fee expenses', async () => {
    const { api, accountId, loan } = await withLoan();
    const res = await api.post(`/api/debts/${loan.id}/payments`, {
      fromAccountId: accountId,
      total: '1000000',
      interest: '200000',
      fees: '10000',
      paidOn: '2026-11-16',
    });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      total: '1000000.0000',
      interest: '200000.0000',
      fees: '10000.0000',
      principal: '790000.0000',
      fromAccount: { id: accountId, name: 'BCA Payroll' },
      description: 'Payment to KTA loan',
    });

    const accounts = (await api.get('/api/accounts')).body.data.accounts as AccountDto[];
    expect(accounts.find((a) => a.id === accountId)!.balance).toBe('0.0000');
    expect(accounts.find((a) => a.id === loan.id)!.balance).toBe('-19210000.0000');

    // The transfer isn't spending; interest and fees are.
    const month = (await api.get('/api/transactions?from=2026-11-01&to=2026-11-30')).body
      .data as TransactionList;
    expect(month.totals).toMatchObject({
      expenses: '210000.0000',
      income: '0.0000',
      transferCount: 1,
    });
    expect(
      month.transactions.map((t) => [t.type, t.amount, t.category?.name ?? null]).sort(),
    ).toEqual([
      ['expense', '10000.0000', 'Fees & charges'],
      ['expense', '200000.0000', 'Interest'],
      ['transfer', '1000000.0000', null],
    ]);

    // A plain transfer into the debt shows in the history too.
    await api.post('/api/transactions', {
      type: 'transfer',
      accountId,
      counterAccountId: loan.id,
      amount: '50000',
      occurredOn: '2026-11-10',
      description: 'Extra',
    });
    const detail = (await api.get(`/api/debts/${loan.id}`)).body.data as DebtDetail;
    expect(detail.outstanding).toBe('19160000.0000');
    expect(
      detail.payments.map((p) => [p.paidOn, p.total, p.principal, p.paymentId !== null]),
    ).toEqual([
      ['2026-11-16', '1000000.0000', '790000.0000', true],
      ['2026-11-10', '50000.0000', '50000.0000', false],
    ]);
    expect(detail.totals).toEqual({
      paid: '1050000.0000',
      interest: '200000.0000',
      fees: '10000.0000',
    });

    // Deleting the payment removes all three transactions.
    expect((await api.delete(`/api/debts/payments/${res.body.data.paymentId}`)).status).toBe(204);
    const after = (await api.get(`/api/debts/${loan.id}`)).body.data as DebtDetail;
    expect(after.outstanding).toBe('19950000.0000');
    expect(after.payments).toHaveLength(1);
    expect((await api.delete(`/api/debts/payments/${res.body.data.paymentId}`)).status).toBe(404);
  });

  it('refuses payments that don’t add up or can’t be recorded', async () => {
    const { user, api, accountId, loan } = await withLoan();
    const pay = (body: Record<string, unknown>) =>
      api.post(`/api/debts/${loan.id}/payments`, {
        fromAccountId: accountId,
        total: '100000',
        paidOn: '2026-11-16',
        ...body,
      });
    expect((await pay({ interest: '90000', fees: '20000' })).status).toBe(400);
    expect((await pay({ fromAccountId: loan.id })).status).toBe(400);
    const wise = await account(api, { name: 'Wise', kind: 'bank', currency: 'USD' });
    const cross = await pay({ fromAccountId: wise.id });
    expect(cross.status).toBe(400);
    expect(cross.body.error.details[0].path).toBe('fromAccountId');

    const { rows } = await ctx.testDb.client.query<{ id: string; version: number }>(
      "select id, version from app.transaction_categories where user_id = $1 and system_key = 'interest'",
      [user.userId],
    );
    await api.post(`/api/categories/${rows[0]!.id}/archive`, { version: rows[0]!.version });
    const archived = await pay({ interest: '5000' });
    expect(archived.status).toBe(400);
    expect(archived.body.error.details[0].path).toBe('interest');
    expect((await pay({})).status).toBe(201); // Without an interest part it still works.
  });

  it('estimates payoff for another monthly payment, or says why it can’t', async () => {
    const { api, loan, card } = await withLoan();
    const faster = (await api.get(`/api/debts/${loan.id}?payment=2000000`)).body.data as DebtDetail;
    const expected = payoffEstimate({
      balance: '20000000.0000',
      annualRate: '12',
      payment: '2000000',
    });
    expect(faster.whatIf).toMatchObject({ months: expected.months, payment: '2000000.0000' });
    const tooLow = (await api.get(`/api/debts/${loan.id}?payment=150000`)).body.data as DebtDetail;
    expect(tooLow.whatIf).toEqual({
      months: null,
      reason: 'payment_too_low',
      payment: '150000.0000',
      firstMonthInterest: '200000.0000',
    });
    await api.put(`/api/debts/${card.id}/terms`, { minimumPayment: '250000' });
    const noRate = (await api.get(`/api/debts/${card.id}`)).body.data as DebtDetail;
    expect(noRate.whatIf).toMatchObject({ months: null, reason: 'no_rate' });
    expect((await api.get(`/api/debts/${loan.id}?payment=abc`)).status).toBe(400);
  });

  it('keeps debt details attached to a debt type, and private', async () => {
    const a = await withLoan();
    const change = await a.api.patch(`/api/accounts/${a.loan.id}`, { kind: 'bank', version: 1 });
    expect(change.status).toBe(409);
    expect(change.body.error.details[0].path).toBe('kind');
    expect(
      (await a.api.patch(`/api/accounts/${a.card.id}`, { kind: 'paylater', version: 1 })).status,
    ).toBe(200);

    const b = await ctx.onboardedUser();
    expect((await b.api.get(`/api/debts/${a.loan.id}`)).status).toBe(404);
    expect((await b.api.put(`/api/debts/${a.loan.id}/terms`, loanTerms)).status).toBe(404);
    expect((await b.api.delete(`/api/debts/${a.loan.id}/terms`)).status).toBe(404);
    expect(
      (
        await b.api.post(`/api/debts/${a.loan.id}/payments`, {
          fromAccountId: b.accountId,
          total: '1',
          paidOn: '2026-11-16',
        })
      ).status,
    ).toBe(404);
    expect(((await b.api.get('/api/debts')).body.data as DebtList).debts).toHaveLength(0);
  });

  it('shows payments due this week in the Overview', async () => {
    const { api, loan } = await withLoan();
    await api.put(`/api/debts/${loan.id}/terms`, { ...loanTerms, dueDay: 20, version: 1 });
    await api.post('/api/transactions', {
      type: 'expense',
      accountId: (await api.get('/api/accounts')).body.data.accounts.find(
        (x: AccountDto) => x.kind === 'bank',
      ).id,
      categoryId: (await api.get('/api/categories')).body.data.categories.find(
        (c: { systemKey: string }) => c.systemKey === 'groceries',
      ).id,
      amount: '1000',
      occurredOn: '2026-11-16',
    });
    const overview = (await api.get('/api/overview')).body.data as OverviewDto;
    expect(overview.upcoming).toContainEqual({
      date: '2026-11-20',
      label: 'KTA loan payment due',
      type: 'transfer',
      amount: '1000000.0000',
      currency: 'IDR',
      confirmFirst: false,
      href: `/app/debts/${loan.id}`,
      kind: 'debt',
    });
  });
});
