import { ArrowLeftRight } from 'lucide-react';
import type { CurrencyCode, TransactionType } from '@monvora/shared';
import { MoneyText } from './money-text';

export interface LedgerItem {
  id: string;
  type: TransactionType;
  description: string;
  category?: string;
  account: string;
  counterAccount?: string;
  /** Always positive; `type` gives the direction. */
  amount: string;
  currency: CurrencyCode;
}

/** A day in the ledger: date on the left, the day's net (excluding transfers) on the right. */
export function LedgerDay({
  label,
  net,
  currency,
  children,
}: {
  label: string;
  net: string;
  currency: CurrencyCode;
  children: React.ReactNode;
}) {
  return (
    <li className="mt-5 first:mt-0">
      <div className="flex items-baseline justify-between border-b border-line-strong pb-1.5 text-xs text-ink-muted">
        <span className="font-medium text-ink">{label}</span>
        <MoneyText amount={net} currency={currency} sign="always" tone="muted" />
      </div>
      <ul>{children}</ul>
    </li>
  );
}

export function LedgerRow({ item }: { item: LedgerItem }) {
  const isTransfer = item.type === 'transfer';
  return (
    <li className="flex items-center justify-between gap-4 border-b border-line py-2.5 last:border-b-0">
      <div className="min-w-0">
        <p className="truncate font-medium text-ink">{item.description}</p>
        <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-ink-muted">
          {isTransfer ? (
            <>
              <ArrowLeftRight aria-hidden className="size-3 shrink-0" strokeWidth={2} />
              <span className="sr-only">Transfer from</span>
              {item.account} <span aria-hidden>→</span>
              <span className="sr-only">to</span> {item.counterAccount}
            </>
          ) : (
            <>
              {item.category} <span aria-hidden>·</span> {item.account}
            </>
          )}
        </p>
      </div>
      {item.type === 'income' ? (
        <MoneyText
          amount={item.amount}
          currency={item.currency}
          sign="always"
          tone="positive"
          className="font-medium"
        />
      ) : item.type === 'expense' ? (
        <MoneyText amount={`-${item.amount}`} currency={item.currency} className="font-medium" />
      ) : (
        <MoneyText
          amount={item.amount}
          currency={item.currency}
          tone="muted"
          className="font-medium"
        />
      )}
    </li>
  );
}
