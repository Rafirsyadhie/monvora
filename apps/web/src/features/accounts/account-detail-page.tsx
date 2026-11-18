import { useState } from 'react';
import { Archive, ArchiveRestore, ArrowLeft, Pencil, Plus, RotateCw, Trash2 } from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import { ACCOUNT_KIND_LABELS, type AccountDto } from '@monvora/shared';
import { AccountBalance } from '@/components/money/account-balance';
import { AccountKindIcon } from '@/components/money/account-kind-icon';
import { RateNote } from '@/components/money/converted';
import { MoneyText } from '@/components/money/money-text';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { InlineAlert, Skeleton, Tag } from '@/components/ui/feedback';
import { useToast } from '@/components/ui/toast';
import { ApiError } from '@/lib/api';
import { formatDate } from '@/lib/dates';
import { useFormat } from '../me/api';
import { useTransactions } from '../transactions/api';
import { useTransactionDialog } from '../transactions/transaction-dialog-context';
import { TransactionLedger } from '../transactions/transaction-ledger';
import { AccountFormDialog } from './account-form';
import { useAccount, useDeleteAccount, useSetAccountArchived } from './api';
import { useDocumentTitle } from '@/lib/document-title';

export function AccountDetailPage() {
  const { id = '' } = useParams();
  const account = useAccount(id);
  useDocumentTitle(account.data?.name ?? 'Account');
  return (
    <main className="mx-auto w-full max-w-4xl animate-page-in px-4 pb-28 pt-6 sm:px-6 lg:pb-16 lg:pt-10">
      <TextLink href="/app/accounts" className="inline-flex items-center gap-1.5 text-[13px]">
        <ArrowLeft aria-hidden className="size-3.5" strokeWidth={2} />
        Accounts
      </TextLink>
      {account.isPending && (
        <div className="mt-6 flex flex-col gap-3" aria-busy="true" aria-label="Loading account">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-4 w-32" />
          <Skeleton className="mt-6 h-9 w-48" />
        </div>
      )}
      {account.isError &&
        (account.error instanceof ApiError && account.error.status === 404 ? (
          <div className="mt-6">
            <h1 tabIndex={-1} className="display text-[28px] leading-[1.15] text-ink outline-none">
              Account not found
            </h1>
            <p className="mt-1 text-ink-muted">It may have been deleted.</p>
            <ButtonLink href="/app/accounts" variant="secondary" className="mt-4">
              Back to accounts
            </ButtonLink>
          </div>
        ) : (
          <InlineAlert
            tone="danger"
            title="Couldn’t load this account"
            className="mt-6"
            action={
              <Button
                size="sm"
                variant="secondary"
                onPress={() => void account.refetch()}
                isPending={account.isFetching}
              >
                <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
                Retry
              </Button>
            }
          >
            {account.error.message}
          </InlineAlert>
        ))}
      {account.data && <AccountDetail account={account.data} />}
    </main>
  );
}

function AccountDetail({ account }: { account: AccountDto }) {
  const fmt = useFormat();
  const toast = useToast();
  const navigate = useNavigate();
  const archive = useSetAccountArchived();
  const remove = useDeleteAccount();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const archived = Boolean(account.archivedAt);
  const canDelete = account.transactionCount === 0;

  async function toggleArchive() {
    try {
      const next = await archive.mutateAsync({
        id: account.id,
        version: account.version,
        archived: !archived,
      });
      toast({
        message: archived ? `${account.name} restored.` : `${account.name} archived.`,
        action: archived
          ? undefined
          : {
              label: 'Undo',
              onAction: () =>
                archive.mutate({ id: next.id, version: next.version, archived: false }),
            },
      });
    } catch (error) {
      toast({ tone: 'danger', message: (error as Error).message });
    }
  }

  return (
    <>
      <div className="mt-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-4">
          <AccountKindIcon kind={account.kind} size="lg" className="mt-1 max-sm:hidden" />
          <div className="min-w-0">
            <h1
              tabIndex={-1}
              className="display flex items-center gap-3 text-[28px] leading-[1.15] text-ink outline-none sm:text-[34px]"
            >
              {account.name}
              {archived && <Tag>Archived</Tag>}
            </h1>
            <p className="mt-1 text-ink-muted">
              {ACCOUNT_KIND_LABELS[account.kind]}
              {account.institution && <> · {account.institution}</>}
              {account.class === 'liability' && (
                <>
                  {' '}
                  ·{' '}
                  <TextLink href={`/app/debts/${account.id}`} className="text-[13px]">
                    Debt details and payments
                  </TextLink>
                </>
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onPress={() => setEditing(true)}>
            <Pencil aria-hidden className="size-3.5" strokeWidth={2} />
            Edit
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onPress={() => void toggleArchive()}
            isPending={archive.isPending}
          >
            {archived ? (
              <ArchiveRestore aria-hidden className="size-3.5" strokeWidth={2} />
            ) : (
              <Archive aria-hidden className="size-3.5" strokeWidth={2} />
            )}
            {archived ? 'Restore' : 'Archive'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            isDisabled={!canDelete}
            onPress={() => setConfirmDelete(true)}
          >
            <Trash2 aria-hidden className="size-3.5" strokeWidth={2} />
            Delete
          </Button>
        </div>
      </div>

      <dl className="mt-8 max-w-md">
        <div className="flex items-baseline justify-between gap-4 border-b border-line-strong pb-3">
          <dt className="font-medium text-ink">Balance</dt>
          <dd className="display text-[clamp(24px,8vw,30px)] leading-tight">
            <AccountBalance
              balance={account.balance}
              accountClass={account.class}
              currency={account.currency}
              locale={fmt.locale}
            />
          </dd>
        </div>
        <Row label={account.class === 'liability' ? 'Owed at start' : 'Opening balance'}>
          <MoneyText
            amount={account.openingBalance.replace(/^-/, '')}
            currency={account.currency}
            locale={fmt.locale}
          />
          <span className="text-ink-muted">
            {' '}
            · {formatDate(account.openingDate, fmt.dateLocale)}
          </span>
        </Row>
        <Row label="Currency">{account.currency}</Row>
        {account.currency !== fmt.currency && (
          <Row label={`In ${fmt.currency}`}>
            {account.baseBalance !== null && account.rate ? (
              <span className="flex flex-col items-end gap-0.5">
                <MoneyText
                  amount={account.baseBalance.replace(/^-/, '')}
                  currency={fmt.currency}
                  locale={fmt.locale}
                />
                <RateNote
                  rate={account.rate.rate}
                  from={account.currency}
                  to={fmt.currency}
                  effectiveDate={account.rate.effectiveDate}
                  locale={fmt.locale}
                  dateLocale={fmt.dateLocale}
                  className="font-normal"
                />
              </span>
            ) : (
              <span className="font-normal text-ink-muted">
                No exchange rate available right now
              </span>
            )}
          </Row>
        )}
        <Row label="Counts toward totals">{account.includeInNetWorth ? 'Yes' : 'No'}</Row>
        <Row label="Transactions">{account.transactionCount}</Row>
      </dl>
      {!canDelete && (
        <p className="mt-3 max-w-md text-xs text-ink-muted">
          Accounts with transactions can’t be deleted. Archive it to hide it while keeping its
          history.
        </p>
      )}

      <AccountTransactions account={account} />

      <AccountFormDialog isOpen={editing} onOpenChange={setEditing} account={account} />
      <ConfirmDialog
        isOpen={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${account.name}?`}
        confirmLabel="Delete account"
        isPending={remove.isPending}
        onConfirm={async () => {
          try {
            await remove.mutateAsync(account.id);
            toast({ message: `${account.name} deleted.` });
            navigate('/app/accounts', { replace: true });
          } catch (error) {
            setConfirmDelete(false);
            toast({ tone: 'danger', message: (error as Error).message });
          }
        }}
      >
        This account has no transactions. Deleting it can’t be undone.
      </ConfirmDialog>
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-2.5">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="figures text-right font-medium text-ink">{children}</dd>
    </div>
  );
}

/** This account's transactions, newest first; transfers show which way money moved. */
function AccountTransactions({ account }: { account: AccountDto }) {
  const dialog = useTransactionDialog();
  const query = useTransactions({ accountId: account.id, sort: 'date_desc' });
  const archived = Boolean(account.archivedAt);
  const transactions = query.data?.pages.flatMap((p) => p.transactions) ?? [];
  const total = query.data?.pages[0]?.totals.count ?? 0;

  return (
    <section aria-labelledby="account-transactions" className="mt-10">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="account-transactions" className="display text-[20px] leading-tight text-ink">
          Transactions
        </h2>
        <div className="flex items-center gap-3">
          {transactions.length > 0 && (
            <TextLink
              href={`/app/transactions?period=all&account=${account.id}`}
              className="text-[13px]"
            >
              Filter and search
            </TextLink>
          )}
          {!archived && (
            <Button
              size="sm"
              variant="secondary"
              onPress={() => dialog.openNew({ accountId: account.id })}
            >
              <Plus aria-hidden className="size-3.5" strokeWidth={2} />
              New transaction
            </Button>
          )}
        </div>
      </div>
      {query.isPending && (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading transactions">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      )}
      {query.isError && (
        <InlineAlert
          tone="danger"
          title="Couldn’t load transactions"
          action={
            <Button
              size="sm"
              variant="secondary"
              onPress={() => void query.refetch()}
              isPending={query.isFetching}
            >
              <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
              Retry
            </Button>
          }
        >
          {query.error.message}
        </InlineAlert>
      )}
      {query.isSuccess && transactions.length === 0 && (
        <p className="border-t border-line-strong py-6 text-ink-muted">
          {archived
            ? 'No transactions. Restore the account to record some.'
            : 'No transactions yet. Income, spending and transfers you record here update the balance.'}
        </p>
      )}
      {transactions.length > 0 && (
        <>
          <TransactionLedger
            label={`${account.name} transactions`}
            transactions={transactions}
            perspectiveAccountId={account.id}
          />
          {query.hasNextPage && (
            <div className="mt-4 flex flex-col items-center gap-2 text-xs text-ink-muted">
              <p>
                Showing {transactions.length} of {total}
              </p>
              <Button
                variant="secondary"
                onPress={() => void query.fetchNextPage()}
                isPending={query.isFetchingNextPage}
              >
                Show more
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
