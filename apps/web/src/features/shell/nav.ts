import {
  CalendarDays,
  ChartLine,
  ChartPie,
  CreditCard,
  FileText,
  FileUp,
  Gauge,
  Lightbulb,
  ReceiptText,
  Repeat,
  Scale,
  Target,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Match only the exact path (for /app). */
  end?: boolean;
}

export interface NavSection {
  title: string | null;
  items: NavItem[];
}

/** Only pages that work are listed; each new feature adds its entry. */
export const NAV_SECTIONS: NavSection[] = [
  { title: null, items: [{ to: '/app', label: 'Overview', icon: Gauge, end: true }] },
  {
    title: 'Money',
    items: [
      { to: '/app/transactions', label: 'Transactions', icon: ReceiptText },
      { to: '/app/recurring', label: 'Recurring', icon: Repeat },
      { to: '/app/accounts', label: 'Accounts', icon: Wallet },
      { to: '/app/data', label: 'Import & export', icon: FileUp },
    ],
  },
  {
    title: 'Plan',
    items: [
      { to: '/app/budgets', label: 'Budgets', icon: ChartPie },
      { to: '/app/goals', label: 'Goals', icon: Target },
      { to: '/app/debts', label: 'Debts', icon: CreditCard },
      { to: '/app/calendar', label: 'Calendar', icon: CalendarDays },
    ],
  },
  {
    title: 'Insight',
    items: [
      { to: '/app/analytics', label: 'Analytics', icon: ChartLine },
      { to: '/app/insights', label: 'Insights', icon: Lightbulb },
      { to: '/app/net-worth', label: 'Net worth', icon: Scale },
      { to: '/app/reports', label: 'Reports', icon: FileText },
    ],
  },
];

/** The nav section a path belongs to ("Money", "Plan", …), for the page eyebrow. */
export function sectionTitleFor(pathname: string): string | null {
  if (pathname.startsWith('/app/settings')) return 'Account';
  for (const section of NAV_SECTIONS) {
    for (const item of section.items) {
      if (item.end ? pathname === item.to : pathname.startsWith(item.to)) return section.title;
    }
  }
  return null;
}
