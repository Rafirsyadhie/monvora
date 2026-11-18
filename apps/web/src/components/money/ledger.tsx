import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight } from 'lucide-react';
import { Button } from 'react-aria-components';
import type { CurrencyCode, TransactionType } from '@monvora/shared';
import { Tag } from '@/components/ui/feedback';
import { cn } from '@/lib/cn';
import { ConvertedAmount } from './converted';
import { MoneyText } from './money-text';

export interface LedgerItem {
  id: string;
  type: TransactionType;
  description: string;
  category?: string;
  /** The category was archived after this was recorded. */
  categoryArchived?: boolean;
  account: string;
  counterAccount?: string;
  /** Always positive; `type` gives the direction. */
  amount: string;
  currency: CurrencyCode;
  /** Shown on the row when the list isn't grouped by day. */
  dateLabel?: string;
  /**
   * For transfers seen from one account: whether money left or arrived.
   * Without it a transfer shows no sign (it's neither income nor spending).
   */
  transferDirection?: 'in' | 'out';
  /** What arrived, for transfers across currencies. */
  counterAmount?: string | null;
  counterCurrency?: CurrencyCode | null;
  /** The amount in the user's base currency (null: no rate yet). */
  baseAmount?: string | null;
  baseCurrency?: CurrencyCode;
}

/** A day in the ledger: date on the left, the day's net (excluding transfers) on the right. */
export function LedgerDay({
  label,
  net,
  currency,
  locale,
  gutter,
  children,
}: {
  label: string;
  net?: string;
  /** Rows have an actions button: keep the net in line with the row amounts. */
  gutter?: boolean;
  currency: CurrencyCode;
  locale?: string;
  children: React.ReactNode;
}) {
  return (
    <li className="mt-3 first:mt-0">
      {/* Sticks while its day scrolls by, so long lists keep their date. */}
      <div
        className={cn(
          'sticky top-0 z-10 flex items-baseline justify-between border-b border-line-strong bg-[var(--row-bg,var(--canvas))] pb-1.5 pt-2 text-xs text-ink-muted',
          gutter && 'pr-11 pointer-coarse:pr-13',
        )}
      >
        <span className="font-medium text-ink">{label}</span>
        {net !== undefined && (
          <MoneyText amount={net} currency={currency} locale={locale} sign="always" tone="muted" />
        )}
      </div>
      <ul>{children}</ul>
    </li>
  );
}

function RowAmount({ item, locale }: { item: LedgerItem; locale?: string }) {
  const common = { currency: item.currency, locale, className: 'font-medium' };
  // Seen from the receiving account, a transfer shows what arrived there.
  if (item.transferDirection === 'in' && item.counterAmount && item.counterCurrency) {
    return (
      <MoneyText
        amount={item.counterAmount}
        currency={item.counterCurrency}
        locale={locale}
        sign="always"
        tone="muted"
        className="font-medium"
      />
    );
  }
  if (item.type === 'income') {
    return <MoneyText amount={item.amount} sign="always" tone="positive" {...common} />;
  }
  if (item.type === 'expense') return <MoneyText amount={`-${item.amount}`} {...common} />;
  if (item.transferDirection === 'out') {
    return <MoneyText amount={`-${item.amount}`} tone="muted" {...common} />;
  }
  if (item.transferDirection === 'in') {
    return <MoneyText amount={item.amount} sign="always" tone="muted" {...common} />;
  }
  return <MoneyText amount={item.amount} tone="muted" {...common} />;
}

const glyphs = {
  income: { Icon: ArrowDownLeft, tile: 'bg-positive-soft text-positive' },
  expense: { Icon: ArrowUpRight, tile: 'bg-sunken text-ink-muted' },
  transfer: { Icon: ArrowLeftRight, tile: 'bg-brand-soft text-brand' },
} as const;

/** Money in, out or between accounts at a glance (the amount's sign says it in text). */
function RowGlyph({ type }: { type: TransactionType }) {
  const { Icon, tile } = glyphs[type];
  return (
    <span
      aria-hidden
      className={cn('flex size-8 shrink-0 items-center justify-center rounded-full', tile)}
    >
      <Icon className="size-4" strokeWidth={2} />
    </span>
  );
}

function RowText({ item }: { item: LedgerItem }) {
  const isTransfer = item.type === 'transfer';
  const title = item.description || (isTransfer ? 'Transfer' : (item.category ?? ''));
  return (
    <span className="block min-w-0">
      <span className="block truncate font-medium text-ink">{title}</span>
      <span className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-ink-muted">
        {item.dateLabel && (
          <>
            <span className="shrink-0">{item.dateLabel}</span>
            <span aria-hidden>·</span>
          </>
        )}
        {isTransfer ? (
          <span className="flex min-w-0 items-center gap-1 truncate">
            <span className="sr-only">Transfer from</span>
            <span className="truncate">{item.account}</span>
            <span aria-hidden>→</span>
            <span className="sr-only">to</span>
            <span className="truncate">{item.counterAccount}</span>
          </span>
        ) : (
          <span className="flex min-w-0 items-center gap-1">
            {item.description && (
              <>
                <span className="truncate">{item.category}</span>
                {item.categoryArchived && <Tag className="h-4 px-1.5 text-[10px]">Archived</Tag>}
                <span aria-hidden>·</span>
              </>
            )}
            {!item.description && item.categoryArchived && (
              <>
                <Tag className="h-4 px-1.5 text-[10px]">Archived category</Tag>
                <span aria-hidden>·</span>
              </>
            )}
            <span className="truncate">{item.account}</span>
          </span>
        )}
      </span>
    </span>
  );
}

/**
 * One transaction. With `onPress` the row opens it (for editing); `actions`
 * sits beside the row, never inside the pressable area.
 */
export function LedgerRow({
  item,
  locale,
  onPress,
  actions,
}: {
  item: LedgerItem;
  locale?: string;
  onPress?: () => void;
  actions?: React.ReactNode;
}) {
  const body = (
    <>
      <span className="flex min-w-0 items-center gap-3">
        <RowGlyph type={item.type} />
        <RowText item={item} />
      </span>
      <span className="flex shrink-0 flex-col items-end">
        <RowAmount item={item} locale={locale} />
        {item.type !== 'transfer' && item.baseCurrency && item.currency !== item.baseCurrency && (
          <ConvertedAmount
            amount={item.baseAmount ?? null}
            currency={item.baseCurrency}
            locale={locale ?? 'en-ID'}
          />
        )}
      </span>
    </>
  );
  return (
    <li className="flex items-center gap-1 border-b border-line last:border-b-0">
      {onPress ? (
        <Button
          onPress={onPress}
          className={cn(
            'flex min-w-0 flex-1 cursor-default items-center justify-between gap-4 rounded-control px-2 py-2.5 text-left outline-none',
            // Bleed the hover into the margin so text stays on the column edge.
            actions ? '-ml-2' : '-mx-2',
            'transition-colors duration-150 data-hovered:bg-sunken data-pressed:bg-sunken',
            'data-focus-visible:outline-2 data-focus-visible:-outline-offset-2 data-focus-visible:outline-brand',
          )}
        >
          {body}
        </Button>
      ) : (
        <div className="flex min-w-0 flex-1 items-center justify-between gap-4 py-2.5">{body}</div>
      )}
      {actions && <div className="shrink-0">{actions}</div>}
    </li>
  );
}
