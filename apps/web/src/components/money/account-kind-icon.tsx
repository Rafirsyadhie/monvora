import {
  Banknote,
  CalendarClock,
  CreditCard,
  FileMinus,
  HandCoins,
  Landmark,
  Package,
  PiggyBank,
  Smartphone,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';
import { accountClassOf, type AccountKind } from '@monvora/shared';
import { cn } from '@/lib/cn';

const ICONS: Record<AccountKind, LucideIcon> = {
  cash: Banknote,
  bank: Landmark,
  savings: PiggyBank,
  e_wallet: Smartphone,
  investment: TrendingUp,
  credit_card: CreditCard,
  paylater: CalendarClock,
  loan: HandCoins,
  other_asset: Package,
  other_liability: FileMinus,
};

/**
 * The kind of an account at a glance: a tile tinted petrol for what you own,
 * neutral for what you owe. Decorative; the kind is always written beside it.
 */
export function AccountKindIcon({
  kind,
  size = 'md',
  className,
}: {
  kind: AccountKind;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const Icon = ICONS[kind];
  const owed = accountClassOf(kind) === 'liability';
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-control',
        size === 'lg' ? 'size-11' : size === 'sm' ? 'size-7' : 'size-9',
        owed ? 'bg-sunken text-ink-muted' : 'bg-brand-soft text-brand',
        className,
      )}
    >
      <Icon
        className={size === 'lg' ? 'size-5' : size === 'sm' ? 'size-3.5' : 'size-[18px]'}
        strokeWidth={1.75}
      />
    </span>
  );
}
