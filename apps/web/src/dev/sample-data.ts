/**
 * Illustrative data for the interface review sheet only. Labelled "Sample
 * data" wherever it renders; never used by the product.
 */
import type { BudgetStatus } from '@/components/money/budget-meter';
import type { LedgerItem } from '@/components/money/ledger';

export const samplePeriod = { label: 'November 2026', elapsed: 14 / 30, daysLeft: 16 };

export const sampleStatement = { income: '12450000', expenses: '7832500', net: '4617500' };

export const sampleLedger: { label: string; net: string; items: LedgerItem[] }[] = [
  {
    label: 'Fri, 14 Nov',
    net: '-220000',
    items: [
      {
        id: 't1',
        type: 'expense',
        description: 'Hero Supermarket',
        category: 'Groceries',
        account: 'BCA Debit',
        amount: '182000',
        currency: 'IDR',
      },
      {
        id: 't2',
        type: 'transfer',
        description: 'GoPay top-up',
        account: 'BCA Debit',
        counterAccount: 'GoPay',
        amount: '200000',
        currency: 'IDR',
      },
      {
        id: 't3',
        type: 'expense',
        description: 'Kopi Kenangan',
        category: 'Eating out',
        account: 'GoPay',
        amount: '38000',
        currency: 'IDR',
      },
    ],
  },
  {
    label: 'Thu, 13 Nov',
    net: '3250000',
    items: [
      {
        id: 't4',
        type: 'income',
        description: 'Design retainer, Studio Arka',
        category: 'Freelance',
        account: 'Bank Jago',
        amount: '3500000',
        currency: 'IDR',
      },
      {
        id: 't5',
        type: 'expense',
        description: 'PLN electricity token',
        category: 'Utilities',
        account: 'BCA Debit',
        amount: '250000',
        currency: 'IDR',
      },
    ],
  },
  {
    label: 'Wed, 12 Nov',
    net: '-186000',
    items: [
      {
        id: 't6',
        type: 'expense',
        description: 'Netflix',
        category: 'Subscriptions',
        account: 'BNI Credit Card',
        amount: '186000',
        currency: 'IDR',
      },
    ],
  },
];

export const sampleBudgets: {
  name: string;
  spent: string;
  limit: string;
  remaining: string;
  status: BudgetStatus;
}[] = [
  {
    name: 'Groceries',
    spent: '1240000',
    limit: '2000000',
    remaining: '760000',
    status: 'spending_fast',
  },
  { name: 'Eating out', spent: '980000', limit: '800000', remaining: '-180000', status: 'over' },
  { name: 'Transport', spent: '310000', limit: '750000', remaining: '440000', status: 'on_track' },
  {
    name: 'Subscriptions',
    spent: '486000',
    limit: '550000',
    remaining: '64000',
    status: 'near_limit',
  },
];

export const sampleAccounts = ['BCA Debit', 'Bank Jago', 'GoPay', 'Cash wallet', 'BNI Credit Card'];
