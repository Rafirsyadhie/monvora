import { ProgressRing } from '@/components/charts/progress-ring';
import { AccountKindIcon } from '@/components/money/account-kind-icon';
import { ChevronRight, RotateCw } from 'lucide-react';
import { ACCOUNT_KIND_LABELS, type DebtList, type DebtSummaryDto } from '@monvora/shared';
import { CardLink, cardRowClass } from '@/components/ui/card-link';
import { cn } from '@/lib/cn';
import { MoneyText } from '@/components/money/money-text';
import { Button, ButtonLink } from '@/components/ui/button';
import { InlineAlert, Skeleton } from '@/components/ui/feedback';
import { formatDate } from '@/lib/dates';
import { signOf } from '@/lib/money';
import { useFormat } from '../me/api';
import { Page } from '../shell/app-shell';
import { useDebts } from './api';
import { PayoffText } from './payoff-text';

export function DebtsPage() {
  const debts = useDebts();
  return (
    <Page title="Debts" description="Cards, paylater and loans: what you owe and when it’s repaid.">
      {debts.isPending && (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading debts">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      )}
      {debts.isError && (
        <InlineAlert
          tone="danger"
          title="Couldn’t load debts"
          action={
            <Button
              size="sm"
              variant="secondary"
              onPress={() => void debts.refetch()}
              isPending={debts.isFetching}
            >
              <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
              Retry
            </Button>
          }
        >
          {debts.error.message}
        </InlineAlert>
      )}
      {debts.data && debts.data.debts.length === 0 && (
        <div className="border-t border-line-strong py-10 text-center">
          <p className="font-medium text-ink">No debts tracked</p>
          <p className="mx-auto mt-1 max-w-sm text-ink-muted">
            Credit cards, paylater and loans appear here once you add them as accounts. Then add the
            rate and minimum from your statement to see when each is repaid.
          </p>
          <ButtonLink href="/app/accounts" variant="primary" className="mt-4">
            Add a card or loan
          </ButtonLink>
        </div>
      )}
      {debts.data && debts.data.debts.length > 0 && <DebtOverview list={debts.data} />}
    </Page>
  );
}

function DebtOverview({ list }: { list: DebtList }) {
  const fmt = useFormat();
  const money = { currency: list.currency, locale: fmt.locale };
  const due = list.debts
    .filter((d) => d.nextDueDate)
    .sort((a, b) => (a.nextDueDate! < b.nextDueDate! ? -1 : 1))[0];
  return (
    <div className="flex flex-col gap-8">
      <dl className="grid border-y border-line-strong sm:grid-cols-3 sm:divide-x sm:divide-line">
        <Figure label="Owed in total">
          <MoneyText amount={list.totalOutstanding} {...money} />
        </Figure>
        <Figure label="Minimum payments">
          <MoneyText amount={list.totalMinimum} {...money} />
          <span className="text-xs font-normal text-ink-muted"> a month</span>
        </Figure>
        <Figure label="Next due">
          {due ? (
            <span className="text-base">
              {formatDate(due.nextDueDate!, fmt.dateLocale)}
              <span className="block text-xs font-normal text-ink-muted">{due.name}</span>
            </span>
          ) : (
            <span className="text-base font-normal text-ink-muted">Add due days</span>
          )}
        </Figure>
      </dl>
      <ul className="border-t border-line-strong" aria-label="Debts">
        {list.debts.map((d) => (
          <DebtRow key={d.accountId} debt={d} />
        ))}
      </ul>
    </div>
  );
}

function Figure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-2.5 last:border-b-0 sm:flex-col sm:gap-1 sm:border-b-0 sm:px-4 sm:py-3 sm:first:pl-0">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="display text-[22px] leading-tight sm:text-2xl">{children}</dd>
    </div>
  );
}

function DebtRow({ debt }: { debt: DebtSummaryDto }) {
  const fmt = useFormat();
  const money = { currency: debt.currency, locale: fmt.locale };
  const repaid = signOf(debt.outstanding) <= 0;
  return (
    <li className="border-b border-line">
      <div className={cn(cardRowClass, 'flex items-center gap-4 py-4')}>
        {debt.progress !== null ? (
          <ProgressRing progress={debt.progress} size={56} />
        ) : (
          <AccountKindIcon kind={debt.kind} size="lg" className="mx-1.5" />
        )}
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-4">
            <span className="min-w-0">
              <CardLink
                to={`/app/debts/${debt.accountId}`}
                className="block truncate font-medium text-ink"
              >
                {debt.name}
              </CardLink>
              <span className="block truncate text-xs text-ink-muted">
                {ACCOUNT_KIND_LABELS[debt.kind]}
                {debt.terms?.lender && <> · {debt.terms.lender}</>}
                {debt.terms?.interestRate && <> · {Number(debt.terms.interestRate)}% a year</>}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="text-right">
                {repaid ? (
                  <span className="font-medium text-ink-muted">Repaid</span>
                ) : (
                  <>
                    <MoneyText amount={debt.outstanding} {...money} className="font-medium" />
                    <span className="block text-xs text-ink-muted">owed</span>
                  </>
                )}
              </span>
              <ChevronRight
                aria-hidden
                className="size-4 text-ink-subtle transition-transform group-hover:translate-x-0.5"
              />
            </span>
          </span>
          <span className="mt-1.5 flex flex-wrap justify-between gap-x-4 gap-y-0.5 text-xs text-ink-muted">
            <span>
              {debt.progress !== null && <>{Math.round(debt.progress * 100)}% repaid · </>}
              {debt.nextDueDate ? (
                <>
                  Due {formatDate(debt.nextDueDate, fmt.dateLocale)}
                  {debt.terms?.minimumPayment && (
                    <>
                      {' '}
                      · minimum{' '}
                      <MoneyText amount={debt.terms.minimumPayment} {...money} tone="muted" />
                    </>
                  )}
                </>
              ) : debt.terms ? (
                'No due day'
              ) : (
                'Add the details from your statement'
              )}
            </span>
            {debt.payoff && (
              <span>
                <PayoffText payoff={debt.payoff} currency={debt.currency} short />
              </span>
            )}
          </span>
        </span>
      </div>
    </li>
  );
}
