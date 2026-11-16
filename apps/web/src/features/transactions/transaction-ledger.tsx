import { Copy, Pencil, Trash2 } from 'lucide-react';
import { addDays, type TransactionDto } from '@monvora/shared';
import { LedgerDay, LedgerRow, type LedgerItem } from '@/components/money/ledger';
import { ActionMenu, ActionMenuItem } from '@/components/ui/menu';
import { useToast } from '@/components/ui/toast';
import { formatDate } from '@/lib/dates';
import { useFormat, type FormatContext } from '../me/api';
import { toInput, useCreateTransaction, useDeleteTransaction } from './api';
import { useTransactionDialog } from './transaction-dialog-context';

export function dayLabel(date: string, fmt: FormatContext): string {
  if (date === fmt.today) return 'Today';
  if (date === addDays(fmt.today, -1)) return 'Yesterday';
  return formatDate(
    date,
    fmt.dateLocale,
    date.slice(0, 4) === fmt.today.slice(0, 4) ? 'day' : 'dayYear',
  );
}

function toLedgerItem(t: TransactionDto, perspectiveAccountId?: string): LedgerItem {
  const category = t.category
    ? t.category.parentName
      ? `${t.category.parentName} › ${t.category.name}`
      : t.category.name
    : undefined;
  return {
    id: t.id,
    type: t.type,
    description: t.description,
    category,
    categoryArchived: t.category?.archived,
    account: t.account.name,
    counterAccount: t.counterAccount?.name,
    amount: t.amount,
    currency: t.currency,
    counterAmount: t.counterAmount,
    counterCurrency: t.counterCurrency,
    baseAmount: t.baseAmount,
    baseCurrency: t.baseCurrency,
    transferDirection:
      t.type === 'transfer' && perspectiveAccountId
        ? t.account.id === perspectiveAccountId
          ? 'out'
          : 'in'
        : undefined,
  };
}

/**
 * Transactions as a ledger. Date-sorted lists are grouped by day with each
 * day's net; other sorts are a flat list with the date on every row.
 */
export function TransactionLedger({
  transactions,
  dayNets,
  grouped = true,
  perspectiveAccountId,
  label,
}: {
  transactions: TransactionDto[];
  dayNets?: Record<string, string>;
  grouped?: boolean;
  /** On an account page, transfers show whether money left or arrived. */
  perspectiveAccountId?: string;
  label: string;
}) {
  const fmt = useFormat();
  const dialog = useTransactionDialog();
  const toast = useToast();
  const remove = useDeleteTransaction();
  const restore = useCreateTransaction();

  async function onDelete(t: TransactionDto) {
    try {
      await remove.mutateAsync({ id: t.id, version: t.version });
      toast({
        message: 'Transaction deleted.',
        action: {
          label: 'Undo',
          onAction: () =>
            restore.mutate(toInput(t), {
              onError: (error) => toast({ tone: 'danger', message: error.message }),
            }),
        },
      });
    } catch (error) {
      toast({ tone: 'danger', message: (error as Error).message });
    }
  }

  const row = (t: TransactionDto, withDate: boolean) => {
    const item = toLedgerItem(t, perspectiveAccountId);
    if (withDate) item.dateLabel = dayLabel(t.occurredOn, fmt);
    const name = t.description || item.category || 'transfer';
    return (
      <LedgerRow
        key={t.id}
        item={item}
        locale={fmt.locale}
        onPress={() => dialog.openEdit(t)}
        actions={
          <ActionMenu label={`Actions for ${name}`}>
            <ActionMenuItem onAction={() => dialog.openEdit(t)}>
              <Pencil aria-hidden className="size-4" strokeWidth={1.75} />
              Edit
            </ActionMenuItem>
            <ActionMenuItem
              onAction={() => dialog.openNew({ ...toInput(t), occurredOn: fmt.today })}
            >
              <Copy aria-hidden className="size-4" strokeWidth={1.75} />
              Duplicate
            </ActionMenuItem>
            <ActionMenuItem danger onAction={() => void onDelete(t)}>
              <Trash2 aria-hidden className="size-4" strokeWidth={1.75} />
              Delete
            </ActionMenuItem>
          </ActionMenu>
        }
      />
    );
  };

  if (!grouped) {
    return (
      <ul aria-label={label} className="border-t border-line-strong">
        {transactions.map((t) => row(t, true))}
      </ul>
    );
  }

  const days: { date: string; items: TransactionDto[] }[] = [];
  for (const t of transactions) {
    const last = days[days.length - 1];
    if (last?.date === t.occurredOn) last.items.push(t);
    else days.push({ date: t.occurredOn, items: [t] });
  }
  return (
    <ul aria-label={label}>
      {days.map((day) => (
        <LedgerDay
          key={day.date}
          label={dayLabel(day.date, fmt)}
          net={dayNets?.[day.date]}
          currency={fmt.currency}
          locale={fmt.locale}
          gutter
        >
          {day.items.map((t) => row(t, false))}
        </LedgerDay>
      ))}
    </ul>
  );
}
