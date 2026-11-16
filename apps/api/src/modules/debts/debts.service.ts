import { and, eq } from 'drizzle-orm';
import {
  addMonths,
  todayIn,
  type AccountDto,
  type CurrencyCode,
  type DebtDetail,
  type DebtList,
  type DebtPaymentDto,
  type DebtPaymentInput,
  type DebtSummaryDto,
  type DebtTermsDto,
  type DebtTermsInput,
  type PayoffDto,
} from '@monvora/shared';
import { convertAmount, dec, nextDueDate, payoffEstimate, toScale } from '@monvora/finance';
import type { AuthContext } from '../../auth/types.js';
import type { AppDatabase, AppTransaction } from '../../db/client.js';
import { transactionCategories } from '../../db/schema/index.js';
import { withUser } from '../../db/rls.js';
import { AppError } from '../../http/errors.js';
import * as accountsRepo from '../accounts/accounts.repository.js';
import { toAccountDto, withBaseValues } from '../accounts/accounts.service.js';
import type { RateService } from '../exchange-rates/rates.service.js';
import { loadMe } from '../me/me.service.js';
import { insertTransactionWith, resolveFx } from '../transactions/transactions.service.js';
import * as repo from './debts.repository.js';

function fieldError(path: string, message: string): never {
  throw new AppError('VALIDATION_ERROR', message, [{ path, message }]);
}

function toTermsDto(t: repo.TermsRow): DebtTermsDto {
  return {
    lender: t.lender,
    interestRate: t.interestRate,
    minimumPayment: t.minimumPayment,
    dueDay: t.dueDay,
    originalAmount: t.originalAmount,
    startDate: t.startDate,
    notes: t.notes,
    version: t.version,
  };
}

/** Payoff at a monthly payment. Needs the rate; without it there's no honest estimate. */
function payoff(
  outstanding: string,
  terms: repo.TermsRow | undefined,
  payment: string | null,
  today: string,
): PayoffDto | null {
  if (!payment) return null;
  if (!terms?.interestRate) {
    return { months: null, reason: 'no_rate', payment, firstMonthInterest: null };
  }
  const estimate = payoffEstimate({
    balance: outstanding,
    annualRate: terms.interestRate,
    payment,
  });
  if (estimate.months === null) {
    return {
      months: null,
      reason: estimate.reason,
      payment,
      firstMonthInterest: estimate.firstMonthInterest,
    };
  }
  // The first payment falls on the next due date (or a month from today).
  const first = terms.dueDay ? nextDueDate(terms.dueDay, today) : addMonths(today, 1);
  return {
    months: estimate.months,
    payoffDate: addMonths(first, Math.max(estimate.months - 1, 0)),
    totalInterest: estimate.totalInterest,
    totalPaid: estimate.totalPaid,
    payment,
  };
}

function summarize(
  account: AccountDto,
  terms: repo.TermsRow | undefined,
  today: string,
): DebtSummaryDto {
  // Liability balances are negative while money is owed.
  const outstanding = toScale(dec(account.balance).negated());
  const baseOutstanding =
    account.baseBalance === null ? null : toScale(dec(account.baseBalance).negated());
  const original = terms?.originalAmount ?? null;
  const repaid = original ? toScale(dec(original).minus(outstanding)) : null;
  const progress =
    original && repaid
      ? Math.min(Math.max(dec(repaid).dividedBy(original).toNumber(), 0), 1)
      : null;
  const owed = dec(outstanding).greaterThan(0);
  return {
    accountId: account.id,
    name: account.name,
    kind: account.kind,
    currency: account.currency,
    institution: account.institution,
    outstanding,
    baseOutstanding,
    terms: terms ? toTermsDto(terms) : null,
    repaid,
    progress,
    nextDueDate: owed && terms?.dueDay ? nextDueDate(terms.dueDay, today) : null,
    payoff: owed ? payoff(outstanding, terms, terms?.minimumPayment ?? null, today) : null,
  };
}

/** The user's liability accounts (active, or one by id) with balances in the base currency. */
async function loadDebts(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  accountId?: string,
) {
  const loaded = await withUser(db, auth, async (tx) => {
    const me = await loadMe(tx, auth);
    const accounts = (
      await accountsRepo.listAccounts(tx, auth.userId, { includeArchived: Boolean(accountId) })
    )
      .map(toAccountDto)
      .filter((a) => a.class === 'liability' && (accountId ? a.id === accountId : !a.archivedAt));
    const terms = await repo.termsFor(
      tx,
      auth.userId,
      accounts.map((a) => a.id),
    );
    return { accounts, terms, base: me.profile.baseCurrency, today: todayIn(me.profile.timezone) };
  });
  const { accounts } = await withBaseValues(rates, loaded.base, loaded.today, loaded.accounts);
  const termsById = new Map(loaded.terms.map((t) => [t.accountId, t]));
  return { ...loaded, accounts, termsById };
}

export async function listDebts(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
): Promise<DebtList> {
  const { accounts, termsById, base, today } = await loadDebts(db, rates, auth);
  const debts = accounts.map((a) => summarize(a, termsById.get(a.id), today));
  let totalOutstanding = dec('0');
  let totalMinimum = dec('0');
  for (const [i, debt] of debts.entries()) {
    if (debt.baseOutstanding && dec(debt.baseOutstanding).greaterThan(0)) {
      totalOutstanding = totalOutstanding.plus(debt.baseOutstanding);
    }
    const minimum = debt.terms?.minimumPayment;
    const account = accounts[i]!;
    if (minimum && dec(debt.outstanding).greaterThan(0)) {
      if (account.currency === base) totalMinimum = totalMinimum.plus(minimum);
      else if (account.rate)
        totalMinimum = totalMinimum.plus(convertAmount(minimum, account.rate.rate));
    }
  }
  return {
    debts,
    totalOutstanding: toScale(totalOutstanding),
    totalMinimum: toScale(totalMinimum),
    currency: base as CurrencyCode,
  };
}

export async function getDebt(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  accountId: string,
  whatIfPayment: string | undefined,
): Promise<DebtDetail> {
  const { accounts, termsById, today } = await loadDebts(db, rates, auth, accountId);
  const account = accounts[0];
  if (!account) throw new AppError('NOT_FOUND', 'Debt not found.');
  const terms = termsById.get(account.id);
  const summary = summarize(account, terms, today);
  const { rows, totals } = await withUser(db, auth, async (tx) => ({
    rows: await repo.paymentsInto(tx, auth.userId, account.id),
    totals: await repo.paymentTotals(tx, auth.userId, account.id),
  }));
  const payments: DebtPaymentDto[] = rows.map((r) => {
    const total = r.received ?? '0';
    const interest = r.interest ?? '0.0000';
    const fees = r.fees ?? '0.0000';
    return {
      transactionId: r.transactionId,
      paymentId: r.paymentId,
      paidOn: r.paidOn,
      fromAccount: { id: r.fromId, name: r.fromName },
      total,
      interest,
      fees,
      principal: toScale(dec(total).minus(interest).minus(fees)),
      description: r.description,
    };
  });
  const owed = dec(summary.outstanding).greaterThan(0);
  return {
    ...summary,
    whatIf: owed
      ? payoff(
          summary.outstanding,
          terms,
          whatIfPayment ? toScale(whatIfPayment) : (terms?.minimumPayment ?? null),
          today,
        )
      : null,
    payments,
    totals,
  };
}

async function requireLiability(tx: AppTransaction, userId: string, accountId: string) {
  const account = await accountsRepo.findAccount(tx, userId, accountId);
  if (!account || toAccountDto(account).class !== 'liability') {
    throw new AppError('NOT_FOUND', 'Debt not found.');
  }
  return account;
}

export async function saveTerms(
  db: AppDatabase,
  auth: AuthContext,
  accountId: string,
  input: DebtTermsInput,
): Promise<DebtTermsDto> {
  return withUser(db, auth, async (tx) => {
    const account = await requireLiability(tx, auth.userId, accountId);
    const values = {
      lender: input.lender ?? null,
      interestRate: input.interestRate ?? null,
      minimumPayment: input.minimumPayment ?? null,
      dueDay: input.dueDay ?? null,
      originalAmount: input.originalAmount ?? null,
      startDate: input.startDate ?? null,
      notes: input.notes ?? null,
    };
    const [existing] = await repo.termsFor(tx, auth.userId, [accountId]);
    if (!existing) {
      return toTermsDto(
        await repo.insertTerms(tx, {
          accountId,
          userId: auth.userId,
          accountKind: account.kind,
          ...values,
        }),
      );
    }
    if (input.version === undefined) fieldError('version', 'Reload and try again.');
    const updated = await repo.updateTerms(tx, auth.userId, accountId, input.version, values);
    if (!updated) {
      throw new AppError(
        'CONFLICT',
        'These details changed since you opened them. Reload and try again.',
      );
    }
    return toTermsDto(updated);
  });
}

export async function removeTerms(db: AppDatabase, auth: AuthContext, accountId: string) {
  await withUser(db, auth, async (tx) => {
    await requireLiability(tx, auth.userId, accountId);
    if (!(await repo.deleteTerms(tx, auth.userId, accountId))) {
      throw new AppError('NOT_FOUND', 'This debt has no details to remove.');
    }
  });
}

async function systemCategory(tx: AppTransaction, userId: string, key: 'interest' | 'fees') {
  const [row] = await tx
    .select()
    .from(transactionCategories)
    .where(and(eq(transactionCategories.userId, userId), eq(transactionCategories.systemKey, key)));
  if (!row || row.archivedAt || row.kind !== 'expense') {
    const name = key === 'interest' ? 'Interest' : 'Fees & charges';
    fieldError(key, `Restore the “${name}” expense category to record this part.`);
  }
  return row.id;
}

/**
 * Records a payment: the total moves from the paying account to the debt
 * (a transfer, not spending), and interest and fees become expenses on the
 * debt, so the balance falls by the principal only. All in one unit.
 */
export async function recordPayment(
  db: AppDatabase,
  rates: RateService,
  auth: AuthContext,
  accountId: string,
  input: DebtPaymentInput,
): Promise<DebtPaymentDto> {
  const interest = input.interest ?? '0';
  const fees = input.fees ?? '0';
  if (dec(interest).plus(fees).greaterThan(input.total)) {
    fieldError('interest', 'Interest and fees can’t be more than the total paid.');
  }
  const { debt, from, base } = await withUser(db, auth, async (tx) => {
    const debt = await requireLiability(tx, auth.userId, accountId);
    const from = await accountsRepo.findAccount(tx, auth.userId, input.fromAccountId);
    if (!from || from.id === debt.id)
      fieldError('fromAccountId', 'Choose the account you paid from.');
    if (from.currency !== debt.currency) {
      fieldError(
        'fromAccountId',
        `Pay from an account in ${debt.currency}, or record a transfer with the amount received instead.`,
      );
    }
    return { debt, from, base: (await loadMe(tx, auth)).profile.baseCurrency };
  });
  const fx = await resolveFx(rates, debt.currency, base, input.paidOn);
  return withUser(db, auth, async (tx) => {
    const label = input.note || `Payment to ${debt.name}`;
    const transferId = await insertTransactionWith(
      tx,
      auth,
      {
        type: 'transfer',
        accountId: from.id,
        counterAccountId: debt.id,
        amount: input.total,
        occurredOn: input.paidOn,
        description: label,
      },
      fx,
    );
    const expense = async (key: 'interest' | 'fees', amount: string, what: string) =>
      dec(amount).greaterThan(0)
        ? insertTransactionWith(
            tx,
            auth,
            {
              type: 'expense',
              accountId: debt.id,
              categoryId: await systemCategory(tx, auth.userId, key),
              amount,
              occurredOn: input.paidOn,
              description: `${what} · ${debt.name}`,
            },
            fx,
          )
        : null;
    const interestId = await expense('interest', interest, 'Interest');
    const feeId = await expense('fees', fees, 'Fees');
    const payment = await repo.insertPayment(tx, {
      userId: auth.userId,
      accountId: debt.id,
      currency: debt.currency,
      transferTransactionId: transferId,
      interestTransactionId: interestId,
      feeTransactionId: feeId,
      paidOn: input.paidOn,
      total: input.total,
      interest,
      fees,
    });
    return {
      transactionId: transferId,
      paymentId: payment.id,
      paidOn: payment.paidOn,
      fromAccount: { id: from.id, name: from.name },
      total: payment.total,
      interest: payment.interest,
      fees: payment.fees,
      principal: toScale(dec(payment.total).minus(payment.interest).minus(payment.fees)),
      description: label,
    };
  });
}

/** Deletes a recorded payment with its transfer and its interest and fee expenses. */
export async function deletePayment(db: AppDatabase, auth: AuthContext, paymentId: string) {
  await withUser(db, auth, async (tx) => {
    const payment = await repo.findPayment(tx, auth.userId, paymentId);
    if (!payment) throw new AppError('NOT_FOUND', 'Payment not found.');
    await repo.deletePaymentTransactions(tx, auth.userId, payment);
  });
}
