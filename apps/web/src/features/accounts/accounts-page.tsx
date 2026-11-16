import { useState } from 'react';
import { ChevronRight, Plus, RotateCw } from 'lucide-react';
import { Link } from 'react-router';
import {
  ACCOUNT_KIND_LABELS,
  RATE_SOURCE_LABEL,
  type AccountDto,
  type AccountsSummary,
} from '@monvora/shared';
import { AccountBalance } from '@/components/money/account-balance';
import { ConvertedAmount } from '@/components/money/converted';
import { formatDate } from '@/lib/dates';
import { MoneyText } from '@/components/money/money-text';
import { Button } from '@/components/ui/button';
import { InlineAlert, Skeleton, Tag } from '@/components/ui/feedback';
import { cn } from '@/lib/cn';
import { signOf } from '@/lib/money';
import { useFormat } from '../me/api';
import { Page } from '../shell/app-shell';
import { AccountFormDialog } from './account-form';
import { useAccounts } from './api';

export function AccountsPage() {
  const [formOpen, setFormOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const active = useAccounts();
  const all = useAccounts({ includeArchived: true });
  const archived = (all.data?.accounts ?? []).filter((a) => a.archivedAt);

  return (
    <Page
      title="Accounts"
      description="Where your money is, and what you owe."
      actions={
        <Button variant="primary" onPress={() => setFormOpen(true)}>
          <Plus aria-hidden className="size-4" strokeWidth={2} />
          New account
        </Button>
      }
    >
      {active.isPending && <AccountsSkeleton />}
      {active.isError && (
        <InlineAlert
          tone="danger"
          title="Couldn’t load your accounts"
          action={
            <Button
              size="sm"
              variant="secondary"
              onPress={() => void active.refetch()}
              isPending={active.isFetching}
            >
              <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
              Retry
            </Button>
          }
        >
          {active.error.message}
        </InlineAlert>
      )}
      {active.data && (
        <>
          <Summary summary={active.data.summary} />
          {active.data.accounts.length === 0 ? (
            <div className="mt-8 border-y border-line py-10 text-center">
              <p className="font-medium text-ink">No active accounts</p>
              <p className="mx-auto mt-1 max-w-72 text-[13px] text-ink-muted">
                Add a bank account, e-wallet or cash to start tracking where your money is.
              </p>
              <Button
                variant="primary"
                size="sm"
                className="mt-4"
                onPress={() => setFormOpen(true)}
              >
                <Plus aria-hidden className="size-4" strokeWidth={2} />
                Add account
              </Button>
            </div>
          ) : (
            <>
              <AccountGroup
                title="Cash & accounts"
                accounts={active.data.accounts.filter((a) => a.class === 'asset')}
              />
              <AccountGroup
                title="Credit & loans"
                accounts={active.data.accounts.filter((a) => a.class === 'liability')}
              />
            </>
          )}
          {archived.length > 0 && (
            <div className="mt-8">
              <Button
                variant="ghost"
                size="sm"
                onPress={() => setShowArchived((v) => !v)}
                aria-expanded={showArchived}
              >
                {showArchived ? 'Hide archived' : `Show archived (${archived.length})`}
              </Button>
              {showArchived && <AccountGroup title="Archived" accounts={archived} />}
            </div>
          )}
        </>
      )}
      <AccountFormDialog isOpen={formOpen} onOpenChange={setFormOpen} />
    </Page>
  );
}

function Summary({ summary }: { summary: AccountsSummary }) {
  const fmt = useFormat();
  const netNegative = signOf(summary.net) < 0;
  return (
    <dl className="max-w-md">
      <div className="flex items-baseline justify-between gap-4 py-1">
        <dt className="text-ink-muted">Cash & accounts</dt>
        <dd className="text-base font-medium">
          <MoneyText amount={summary.assets} currency={summary.currency} locale={fmt.locale} />
        </dd>
      </div>
      <div className="flex items-baseline justify-between gap-4 py-1">
        <dt className="text-ink-muted">Owed</dt>
        <dd className="text-base font-medium">
          <MoneyText amount={summary.liabilities} currency={summary.currency} locale={fmt.locale} />
        </dd>
      </div>
      <div className="mt-1 flex items-baseline justify-between gap-4 border-t border-line-strong pt-2">
        <dt className={cn('font-medium', netNegative ? 'text-negative' : 'text-ink')}>Net</dt>
        <dd className="text-2xl font-semibold tracking-tight">
          <MoneyText
            amount={summary.net}
            currency={summary.currency}
            locale={fmt.locale}
            tone={netNegative ? 'negative' : 'plain'}
          />
        </dd>
      </div>
      {(summary.rateDate || summary.unconvertedCount > 0) && (
        <p className="mt-2 text-xs text-ink-muted">
          {summary.rateDate && (
            <>
              Other currencies converted at {RATE_SOURCE_LABEL}s of{' '}
              {formatDate(summary.rateDate, fmt.dateLocale)}.
            </>
          )}
          {summary.unconvertedCount > 0 && (
            <>
              {' '}
              {summary.unconvertedCount}{' '}
              {summary.unconvertedCount === 1 ? 'account is' : 'accounts are'} left out: no exchange
              rate is available right now.
            </>
          )}
        </p>
      )}
    </dl>
  );
}

function AccountGroup({ title, accounts }: { title: string; accounts: AccountDto[] }) {
  const fmt = useFormat();
  if (accounts.length === 0) return null;
  return (
    <section className="mt-8" aria-label={title}>
      <h2 className="border-b border-line-strong pb-1.5 text-xs font-medium text-ink">{title}</h2>
      <ul>
        {accounts.map((a) => (
          <li key={a.id}>
            <Link
              to={`/app/accounts/${a.id}`}
              className="group flex items-center justify-between gap-4 border-b border-line py-3 outline-none transition-colors hover:bg-sunken/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
            >
              <div className="min-w-0">
                <p className="flex items-center gap-2 truncate font-medium text-ink">
                  {a.name}
                  {a.archivedAt && <Tag>Archived</Tag>}
                  {!a.archivedAt && !a.includeInNetWorth && <Tag>Not in totals</Tag>}
                </p>
                <p className="mt-0.5 truncate text-xs text-ink-muted">
                  {ACCOUNT_KIND_LABELS[a.kind]}
                  {a.institution && <> · {a.institution}</>}
                </p>
              </div>
              <span className="flex items-center gap-2 font-medium">
                <span className="flex flex-col items-end">
                  <AccountBalance
                    balance={a.balance}
                    accountClass={a.class}
                    currency={a.currency}
                    locale={fmt.locale}
                  />
                  {a.currency !== fmt.currency && (
                    <ConvertedAmount
                      amount={a.baseBalance && a.baseBalance.replace(/^-/, '')}
                      currency={fmt.currency}
                      locale={fmt.locale}
                      className="font-normal"
                    />
                  )}
                </span>
                <ChevronRight
                  aria-hidden
                  className="size-4 text-ink-subtle transition-transform group-hover:translate-x-0.5"
                />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AccountsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading accounts">
      <div className="flex max-w-md flex-col gap-3">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-7 w-full" />
      </div>
      <div className="mt-10 flex flex-col gap-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex justify-between border-b border-line pb-3">
            <div className="flex flex-col gap-1.5">
              <Skeleton className="h-3.5 w-36" />
              <Skeleton className="h-3 w-20" />
            </div>
            <Skeleton className="h-3.5 w-24" />
          </div>
        ))}
      </div>
    </div>
  );
}
