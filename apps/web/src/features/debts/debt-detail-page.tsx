import { useState, type FormEvent } from 'react';
import { ArrowLeft, Pencil, Plus, RotateCw, Trash2 } from 'lucide-react';
import { useParams, useSearchParams } from 'react-router';
import { ACCOUNT_KIND_LABELS, type DebtDetail, type DebtPaymentDto } from '@monvora/shared';
import { AmountInput } from '@/components/money/amount-input';
import { MoneyText } from '@/components/money/money-text';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { InlineAlert, Skeleton, Tag } from '@/components/ui/feedback';
import { useToast } from '@/components/ui/toast';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/dates';
import { signOf } from '@/lib/money';
import { useFormat } from '../me/api';
import { useDebt, useDeletePayment } from './api';
import { PaymentFormDialog, TermsFormDialog } from './debt-forms';
import { PayoffText } from './payoff-text';
import { useDocumentTitle } from '@/lib/document-title';

export function DebtDetailPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const payment = params.get('payment') ?? undefined;
  const debt = useDebt(id, payment);
  useDocumentTitle(debt.data?.name ?? 'Debt');
  return (
    <main className="mx-auto w-full max-w-4xl animate-page-in px-4 pb-28 pt-6 sm:px-6 lg:pb-16 lg:pt-10">
      <TextLink href="/app/debts" className="inline-flex items-center gap-1.5 text-[13px]">
        <ArrowLeft aria-hidden className="size-3.5" strokeWidth={2} />
        Debts
      </TextLink>
      {debt.isPending && (
        <div className="mt-6 flex flex-col gap-3" aria-busy="true" aria-label="Loading debt">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-10 w-48" />
        </div>
      )}
      {debt.isError &&
        (debt.error instanceof ApiError && debt.error.status === 404 ? (
          <div className="mt-6">
            <h1 tabIndex={-1} className="display text-[28px] leading-[1.15] text-ink outline-none">
              Debt not found
            </h1>
            <p className="mt-1 text-ink-muted">Only credit cards, paylater and loans are debts.</p>
            <ButtonLink href="/app/debts" variant="secondary" className="mt-4">
              Back to debts
            </ButtonLink>
          </div>
        ) : (
          <InlineAlert
            tone="danger"
            title="Couldn’t load this debt"
            className="mt-6"
            action={
              <Button size="sm" variant="secondary" onPress={() => void debt.refetch()}>
                <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
                Retry
              </Button>
            }
          >
            {debt.error.message}
          </InlineAlert>
        ))}
      {debt.data && <Detail debt={debt.data} />}
    </main>
  );
}

function Detail({ debt }: { debt: DebtDetail }) {
  const fmt = useFormat();
  const [editing, setEditing] = useState(false);
  const [paying, setPaying] = useState(false);
  const money = { currency: debt.currency, locale: fmt.locale };
  const owed = signOf(debt.outstanding) > 0;
  const t = debt.terms;
  return (
    <>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1
            tabIndex={-1}
            className="display flex items-center gap-3 text-[28px] leading-[1.15] text-ink outline-none sm:text-[34px]"
          >
            {debt.name}
            {!owed && <Tag tone="positive">Repaid</Tag>}
          </h1>
          <p className="mt-1 text-ink-muted">
            {ACCOUNT_KIND_LABELS[debt.kind]}
            {t?.lender && <> · {t.lender}</>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="sm" onPress={() => setPaying(true)}>
            <Plus aria-hidden className="size-3.5" strokeWidth={2} />
            Record payment
          </Button>
          <Button variant="secondary" size="sm" onPress={() => setEditing(true)}>
            <Pencil aria-hidden className="size-3.5" strokeWidth={2} />
            {t ? 'Edit details' : 'Add details'}
          </Button>
        </div>
      </div>

      <section aria-label="What you owe" className="mt-8 max-w-xl">
        <div className="flex items-baseline justify-between gap-4 border-b border-line-strong pb-3">
          <span className="font-medium text-ink">Owed</span>
          <span className="display text-[clamp(28px,9vw,40px)] leading-none">
            <MoneyText amount={owed ? debt.outstanding : '0'} {...money} />
          </span>
        </div>
        {debt.progress !== null && t?.originalAmount && debt.repaid && (
          <div className="mt-3">
            <div aria-hidden className="h-2 bg-sunken">
              <div
                className="mark-grow h-full bg-brand"
                style={{ width: `${debt.progress * 100}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs text-ink-muted">
              <MoneyText
                amount={debt.repaid.startsWith('-') ? '0' : debt.repaid}
                {...money}
                tone="muted"
              />{' '}
              of <MoneyText amount={t.originalAmount} {...money} tone="muted" /> repaid (
              {Math.round(debt.progress * 100)}%)
            </p>
          </div>
        )}
      </section>

      {t ? (
        <dl className="mt-6 max-w-xl">
          <Row label="Interest rate">
            {t.interestRate ? `${Number(t.interestRate)}% a year` : 'Not set'}
          </Row>
          <Row label="Minimum payment">
            {t.minimumPayment ? <MoneyText amount={t.minimumPayment} {...money} /> : 'Not set'}
          </Row>
          <Row label="Due">
            {t.dueDay
              ? `Day ${t.dueDay} of each month${debt.nextDueDate ? ` · next ${formatDate(debt.nextDueDate, fmt.dateLocale)}` : ''}`
              : 'Not set'}
          </Row>
          {t.startDate && <Row label="Since">{formatDate(t.startDate, fmt.dateLocale)}</Row>}
        </dl>
      ) : (
        <InlineAlert
          tone="info"
          title="Add the details from your statement"
          className="mt-6 max-w-xl"
        >
          The interest rate, minimum payment and due day show when this is repaid and remind you
          before each due date.
        </InlineAlert>
      )}

      {owed && <PayoffSection debt={debt} />}

      <section aria-labelledby="debt-payments" className="mt-10">
        <h2 id="debt-payments" className="mb-1 display text-[20px] leading-tight text-ink">
          Payments
        </h2>
        <p className="mb-2 text-[13px] text-ink-muted">
          Paid so far{' '}
          <MoneyText amount={debt.totals.paid} {...money} className="font-medium text-ink" />
          {signOf(debt.totals.interest) > 0 && (
            <>
              {' '}
              · interest{' '}
              <MoneyText
                amount={debt.totals.interest}
                {...money}
                className="font-medium text-ink"
              />
            </>
          )}
          {signOf(debt.totals.fees) > 0 && (
            <>
              {' '}
              · fees{' '}
              <MoneyText amount={debt.totals.fees} {...money} className="font-medium text-ink" />
            </>
          )}
        </p>
        {debt.payments.length === 0 ? (
          <p className="border-t border-line-strong py-5 text-ink-muted">
            No payments yet. Record one, or add a transfer into this account.
          </p>
        ) : (
          <ul className="border-t border-line-strong" aria-label="Payment history">
            {debt.payments.map((p) => (
              <PaymentRow key={p.transactionId} payment={p} debt={debt} />
            ))}
          </ul>
        )}
      </section>

      <TermsFormDialog debt={debt} isOpen={editing} onOpenChange={setEditing} />
      <PaymentFormDialog debt={debt} isOpen={paying} onOpenChange={setPaying} />
    </>
  );
}

function PayoffSection({ debt }: { debt: DebtDetail }) {
  const fmt = useFormat();
  const [params, setParams] = useSearchParams();
  const [amount, setAmount] = useState(params.get('payment') ?? '');
  const trying = params.get('payment');
  function onSubmit(event: FormEvent) {
    event.preventDefault();
    setParams(amount ? { payment: amount } : {}, { replace: true });
  }
  return (
    <section aria-labelledby="debt-payoff" className="mt-10 max-w-xl">
      <h2 id="debt-payoff" className="mb-2 display text-[20px] leading-tight text-ink">
        When it’s repaid
      </h2>
      <p className={cn('text-ink', !debt.whatIf && 'text-ink-muted')} aria-live="polite">
        {debt.whatIf ? (
          <PayoffText payoff={debt.whatIf} currency={debt.currency} />
        ) : (
          'Add the minimum payment and interest rate, or try a monthly payment below.'
        )}
      </p>
      <form onSubmit={onSubmit} className="mt-4 flex flex-wrap items-start gap-3">
        <AmountInput
          label="Try another monthly payment"
          name="payment"
          currency={debt.currency}
          locale={fmt.locale}
          value={amount}
          onChange={setAmount}
          allowZero={false}
          className="w-64"
        />
        <Button type="submit" variant="secondary" className="mt-6">
          Estimate
        </Button>
        {trying && (
          <Button
            variant="ghost"
            className="mt-6"
            onPress={() => {
              setAmount('');
              setParams({}, { replace: true });
            }}
          >
            Back to minimum
          </Button>
        )}
      </form>
      <p className="mt-1 text-xs text-ink-muted">
        An estimate: interest added monthly at the yearly rate ÷ 12. Statements may differ slightly.
      </p>
    </section>
  );
}

function PaymentRow({ payment, debt }: { payment: DebtPaymentDto; debt: DebtDetail }) {
  const fmt = useFormat();
  const toast = useToast();
  const remove = useDeletePayment();
  const [confirm, setConfirm] = useState(false);
  const money = { currency: debt.currency, locale: fmt.locale };
  const split = signOf(payment.interest) > 0 || signOf(payment.fees) > 0;
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-2.5">
      <span className="min-w-0">
        <span className="block text-ink">{formatDate(payment.paidOn, fmt.dateLocale, 'long')}</span>
        <span className="block text-xs text-ink-muted">
          From {payment.fromAccount.name}
          {split && (
            <>
              {' '}
              · principal <MoneyText amount={payment.principal} {...money} tone="muted" />
              {signOf(payment.interest) > 0 && (
                <>
                  , interest <MoneyText amount={payment.interest} {...money} tone="muted" />
                </>
              )}
              {signOf(payment.fees) > 0 && (
                <>
                  , fees <MoneyText amount={payment.fees} {...money} tone="muted" />
                </>
              )}
            </>
          )}
        </span>
      </span>
      <span className="flex items-center gap-2">
        <MoneyText amount={payment.total} {...money} className="font-medium" />
        {payment.paymentId && (
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Delete payment of ${formatDate(payment.paidOn, fmt.dateLocale)}`}
            onPress={() => setConfirm(true)}
          >
            <Trash2 aria-hidden className="size-4" strokeWidth={1.75} />
          </Button>
        )}
      </span>
      <ConfirmDialog
        isOpen={confirm}
        onOpenChange={setConfirm}
        title="Delete this payment?"
        confirmLabel="Delete payment"
        isPending={remove.isPending}
        onConfirm={async () => {
          try {
            await remove.mutateAsync(payment.paymentId!);
            toast({ message: 'Payment deleted.' });
          } catch (error) {
            toast({ tone: 'danger', message: (error as Error).message });
          }
          setConfirm(false);
        }}
      >
        Its transfer, and its interest and fee expenses, are removed from your ledger.
      </ConfirmDialog>
    </li>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-2.5">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="text-right font-medium text-ink">{children}</dd>
    </div>
  );
}
