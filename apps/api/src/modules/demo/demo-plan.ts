import {
  addDays,
  addMonths,
  dayOfWeek,
  startOfMonth,
  type AccountKind,
  type IsoDate,
} from '@monvora/shared';

/*
 * The "Try the demo" sandbox: about six months of a young professional's money
 * in Jakarta, generated relative to today so it always looks current. Pure and
 * deterministic (a fixed seed), so tests can check it adds up. Amounts are
 * whole rupiah here; the service turns them into decimal strings.
 */

export type DemoAccountKey = 'bank' | 'wallet' | 'cash' | 'savings' | 'card' | 'loan';

export interface DemoAccount {
  key: DemoAccountKey;
  name: string;
  kind: AccountKind;
  /** Signed: what's owed on the card and the loan is negative. */
  openingBalance: number;
}

export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  { key: 'bank', name: 'Main bank', kind: 'bank', openingBalance: 4_500_000 },
  { key: 'wallet', name: 'E-wallet', kind: 'e_wallet', openingBalance: 250_000 },
  { key: 'cash', name: 'Cash', kind: 'cash', openingBalance: 300_000 },
  { key: 'savings', name: 'Savings', kind: 'savings', openingBalance: 8_000_000 },
  { key: 'card', name: 'Credit card', kind: 'credit_card', openingBalance: 0 },
  { key: 'loan', name: 'Motorbike loan', kind: 'loan', openingBalance: -13_500_000 },
];

/** One transaction. `category` is a default category's system key. */
export interface DemoEntry {
  type: 'income' | 'expense' | 'transfer';
  account: DemoAccountKey;
  counter?: DemoAccountKey;
  category?: string;
  amount: number;
  date: IsoDate;
  description: string;
}

/** A monthly recurring rule; dates up to today are posted by the recurring service. */
export interface DemoRule extends Omit<DemoEntry, 'date'> {
  startDate: IsoDate;
  confirmFirst: boolean;
}

export interface DemoPayment {
  debt: 'card' | 'loan';
  total: number;
  interest: number;
  date: IsoDate;
}

export interface DemoPlan {
  start: IsoDate;
  today: IsoDate;
  entries: DemoEntry[];
  rules: DemoRule[];
  payments: DemoPayment[];
  budgets: { name: string; categories: string[]; amount: number }[];
  goals: {
    name: string;
    target: number;
    targetDate: IsoDate | null;
    contributions: { amount: number; date: IsoDate }[];
  }[];
  /** End-of-day balance per account, lowest seen (for checks). */
  lowest: Record<DemoAccountKey, number>;
  /** End balances, as the app will compute them. */
  balances: Record<DemoAccountKey, number>;
}

export const LOAN_RATE_PERCENT = 10.5;
const LOAN_PAYMENT = 1_100_000;

/** Small fast PRNG (mulberry32): the same demo every time. */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Monthly rules: [rule, day of month]. */
const MONTHLY: [Omit<DemoRule, 'startDate' | 'confirmFirst'>, number][] = [
  [
    {
      type: 'income',
      account: 'bank',
      category: 'salary',
      amount: 14_500_000,
      description: 'Salary',
    },
    1,
  ],
  [
    {
      type: 'expense',
      account: 'bank',
      category: 'housing',
      amount: 3_200_000,
      description: 'Rent',
    },
    1,
  ],
  [
    {
      type: 'expense',
      account: 'bank',
      category: 'utilities',
      amount: 385_000,
      description: 'Home internet',
    },
    5,
  ],
  [
    {
      type: 'expense',
      account: 'bank',
      category: 'subscriptions',
      amount: 150_000,
      description: 'Phone plan',
    },
    10,
  ],
  [
    {
      type: 'expense',
      account: 'card',
      category: 'subscriptions',
      amount: 350_000,
      description: 'Gym membership',
    },
    3,
  ],
  [
    {
      type: 'transfer',
      account: 'bank',
      counter: 'savings',
      amount: 2_000_000,
      description: 'To savings',
    },
    26,
  ],
  [
    {
      type: 'expense',
      account: 'bank',
      category: 'family',
      amount: 1_000_000,
      description: 'Money for parents',
    },
    26,
  ],
];

/** Electricity varies, so its rule waits for confirmation; past months are plain entries. */
const ELECTRICITY = [412_000, 468_000, 495_000, 441_000, 430_000, 476_000];

const onDay = (month: IsoDate, day: number) => addDays(month, day - 1);

export function buildDemoPlan(today: IsoDate): DemoPlan {
  const rand = random(20261117);
  const between = (min: number, max: number) =>
    Math.round((min + rand() * (max - min)) / 500) * 500;
  const pick = <T>(items: readonly T[]) => items[Math.floor(rand() * items.length)]!;

  const start = startOfMonth(addMonths(today, -5));
  const lastMonth = startOfMonth(addMonths(today, -1));
  const months = Array.from({ length: 6 }, (_, i) => addMonths(start, i));

  const balances = Object.fromEntries(
    DEMO_ACCOUNTS.map((a) => [a.key, a.openingBalance]),
  ) as Record<DemoAccountKey, number>;
  const lowest = { ...balances };
  const entries: DemoEntry[] = [];
  const payments: DemoPayment[] = [];

  const apply = (e: Omit<DemoEntry, 'date'>) => {
    if (e.type === 'income') balances[e.account] += e.amount;
    else balances[e.account] -= e.amount;
    if (e.type === 'transfer') balances[e.counter!] += e.amount;
  };
  const add = (e: DemoEntry) => {
    entries.push(e);
    apply(e);
  };
  // Top up the e-wallet or withdraw cash before a spend would overdraw it.
  const spend = (e: DemoEntry) => {
    if (e.account === 'wallet' && balances.wallet - e.amount < 50_000) {
      add({ ...topUp, date: e.date });
    }
    if (e.account === 'cash' && balances.cash - e.amount < 20_000) {
      add({ ...withdrawal, date: e.date });
    }
    add(e);
  };
  const topUp: Omit<DemoEntry, 'date'> = {
    type: 'transfer',
    account: 'bank',
    counter: 'wallet',
    amount: 1_000_000,
    description: 'E-wallet top-up',
  };
  const withdrawal: Omit<DemoEntry, 'date'> = {
    type: 'transfer',
    account: 'bank',
    counter: 'cash',
    amount: 500_000,
    description: 'Cash withdrawal',
  };

  const rules: DemoRule[] = MONTHLY.map(([rule, day]) => {
    const first = onDay(start, day);
    return { ...rule, startDate: first, confirmFirst: false };
  });
  const electricityRule: DemoRule = {
    type: 'expense',
    account: 'bank',
    category: 'utilities',
    amount: 450_000,
    description: 'Electricity',
    startDate: onDay(startOfMonth(addMonths(today, 1)), 8),
    confirmFirst: true,
  };
  if (onDay(startOfMonth(today), 8) > today) {
    electricityRule.startDate = onDay(startOfMonth(today), 8);
  }
  rules.push(electricityRule);

  let cardSpentThisMonth = 0;
  let cardSpentLastMonth = 0;
  const cardSpend = (e: DemoEntry) => {
    if (e.account === 'card' && e.type === 'expense') cardSpentThisMonth += e.amount;
  };
  const largeExpenseDate = addDays(today, -8);

  for (let date = start; date <= today; date = addDays(date, 1)) {
    const dom = Number(date.slice(8));
    const weekday = dayOfWeek(date);
    const workday = weekday >= 1 && weekday <= 5;
    const monthIndex = months.findIndex((m) => m === startOfMonth(date));
    if (dom === 1) {
      cardSpentLastMonth = cardSpentThisMonth;
      cardSpentThisMonth = 0;
    }
    const today_: DemoEntry[] = [];
    const push = (e: Omit<DemoEntry, 'date'>) => today_.push({ ...e, date });

    // Scheduled first: salary, bills, the savings transfer.
    for (const [rule, day] of MONTHLY) {
      if (dom === day) {
        apply(rule);
        if (rule.account === 'card' && rule.type === 'expense') cardSpentThisMonth += rule.amount;
      }
    }

    // Debt payments: the card's last statement in full, the loan's instalment.
    if (dom === 20 && cardSpentLastMonth > 0) {
      payments.push({ debt: 'card', total: cardSpentLastMonth, interest: 0, date });
      balances.bank -= cardSpentLastMonth;
      balances.card += cardSpentLastMonth;
      cardSpentLastMonth = 0;
    }
    if (dom === 15 && balances.loan < 0) {
      const owed = -balances.loan;
      const interest = Math.round((owed * LOAN_RATE_PERCENT) / 100 / 12);
      const total = Math.min(LOAN_PAYMENT, owed + interest);
      payments.push({ debt: 'loan', total, interest, date });
      balances.bank -= total;
      balances.loan += total - interest;
    }

    // Everyday spending.
    if (workday && rand() < 0.55) {
      push({
        type: 'expense',
        account: 'wallet',
        category: 'eating_out',
        amount: between(24_000, 38_000),
        description: 'Coffee',
      });
    }
    if (workday && rand() < 0.8) {
      push({
        type: 'expense',
        account: 'wallet',
        category: 'eating_out',
        amount: between(30_000, 72_000),
        description: 'Lunch',
      });
    }
    if (rand() < (workday ? 0.85 : 0.45)) {
      push({
        type: 'expense',
        account: 'wallet',
        category: 'transport',
        amount: workday ? between(18_000, 42_000) : between(20_000, 65_000),
        description: workday ? 'Ride to work' : 'Ride',
      });
    }
    if (weekday === 6 && rand() < 0.9) {
      push({
        type: 'expense',
        account: rand() < 0.5 ? 'bank' : 'card',
        category: 'groceries',
        amount: between(220_000, 540_000),
        description: 'Groceries',
      });
    }
    if ((weekday === 5 || weekday === 6) && rand() < 0.45) {
      push({
        type: 'expense',
        account: 'card',
        category: 'eating_out',
        amount: between(110_000, 280_000),
        description: 'Dinner with friends',
      });
    }
    if (rand() < 0.3) {
      push({
        type: 'expense',
        account: 'cash',
        category: 'eating_out',
        amount: between(15_000, 40_000),
        description: 'Street food',
      });
    }
    if ((weekday === 0 || weekday === 6) && rand() < 0.25) {
      push({
        type: 'expense',
        account: 'wallet',
        category: 'entertainment',
        amount: between(50_000, 110_000),
        description: 'Cinema',
      });
    }
    if (rand() < 0.06) {
      push({
        type: 'expense',
        account: 'card',
        category: 'shopping',
        amount: between(150_000, 600_000),
        description: pick(['Clothes', 'Household items', 'Books', 'Shoes']),
      });
    }
    if (rand() < 0.03) {
      push({
        type: 'expense',
        account: 'bank',
        category: 'health',
        amount: between(40_000, 180_000),
        description: 'Pharmacy',
      });
    }
    if (dom === 14) {
      push({
        type: 'expense',
        account: 'cash',
        category: 'personal_care',
        amount: 75_000,
        description: 'Haircut',
      });
    }
    if (dom === 12) {
      // Not a recurring rule, so Insights can spot it as a likely subscription.
      push({
        type: 'expense',
        account: 'card',
        category: 'subscriptions',
        amount: 55_000,
        description: 'Music streaming',
      });
    }
    if (dom === 8 && date < electricityRule.startDate) {
      push({
        type: 'expense',
        account: 'bank',
        category: 'utilities',
        amount: ELECTRICITY[monthIndex] ?? 450_000,
        description: 'Electricity',
      });
    }
    if (dom === 28) {
      push({
        type: 'expense',
        account: 'bank',
        category: 'fees',
        amount: 15_000,
        description: 'Account fee',
      });
    }
    // Last month ran high (a trip and a wedding), which Insights should notice.
    if (date === addDays(lastMonth, 9)) {
      push({
        type: 'expense',
        account: 'card',
        category: 'travel',
        amount: 2_150_000,
        description: 'Flight to Bali',
      });
    }
    if (date === addDays(lastMonth, 17)) {
      push({
        type: 'expense',
        account: 'bank',
        category: 'gifts_donations',
        amount: 1_000_000,
        description: 'Wedding gift',
      });
    }
    // One unusually large expense in the last month.
    if (date === largeExpenseDate) {
      push({
        type: 'expense',
        account: 'card',
        category: 'shopping',
        amount: 1_850_000,
        description: 'Phone screen repair',
      });
    }

    for (const e of today_) {
      spend(e);
      cardSpend(e);
    }
    for (const key of Object.keys(balances) as DemoAccountKey[]) {
      lowest[key] = Math.min(lowest[key], balances[key]);
    }
  }

  return {
    start,
    today,
    entries,
    rules,
    payments,
    budgets: [
      { name: 'Groceries', categories: ['groceries'], amount: 1_800_000 },
      { name: 'Eating out', categories: ['eating_out'], amount: 2_000_000 },
      { name: 'Transport', categories: ['transport'], amount: 800_000 },
      { name: 'Fun', categories: ['entertainment'], amount: 400_000 },
    ],
    goals: [
      {
        name: 'Emergency fund',
        target: 30_000_000,
        targetDate: null,
        contributions: [
          { amount: 8_000_000, date: start },
          ...months
            .map((m) => ({ amount: 1_500_000, date: onDay(m, 26) }))
            .filter((c) => c.date <= today),
        ],
      },
      {
        name: 'Trip to Japan',
        target: 24_000_000,
        targetDate: startOfMonth(addMonths(today, 10)),
        contributions: months
          .map((m) => ({ amount: 500_000, date: onDay(m, 27) }))
          .filter((c) => c.date <= today),
      },
    ],
    lowest,
    balances,
  };
}
