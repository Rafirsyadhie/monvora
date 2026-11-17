import { useState } from 'react';
import { Link } from 'react-aria-components';
import { CURRENCIES } from '@monvora/shared';
import { Wordmark } from '@/components/brand/wordmark';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { InlineAlert } from '@/components/ui/feedback';
import { useAuth } from '@/features/auth/auth-provider';
import { useStartDemo } from '@/features/demo/api';
import { cn } from '@/lib/cn';
import { InsightExample, LedgerExample, MonthExample } from './examples';
import { useDocumentTitle } from '@/lib/document-title';

const CURRENCY_COUNT = Object.keys(CURRENCIES).length;

/** The app's own navigation groups, so the page describes what's actually there. */
const CONTENTS = [
  {
    group: 'Money',
    items: [
      ['Transactions', 'Income, spending and transfers, with search, filters and undo.'],
      ['Recurring', 'Salaries and bills that record themselves on schedule, or wait for you.'],
      ['Accounts', 'Cash, bank, e-wallets, cards, paylater and loans, each in its own currency.'],
      ['Import & export', 'Bring in your bank’s CSV; take everything out as CSV or JSON.'],
    ],
  },
  {
    group: 'Plan',
    items: [
      ['Budgets', 'Weekly, monthly or yearly limits, with a pace marker for the period.'],
      ['Goals', 'Set money aside for a target and see what it needs each month.'],
      ['Debts', 'Interest, minimum payments and due dates, with a payoff estimate.'],
      ['Calendar', 'Bills, debt due dates and goal deadlines in one month view.'],
    ],
  },
  {
    group: 'Insight',
    items: [
      ['Overview', 'The month at a glance, with the sections you choose, in your order.'],
      ['Analytics', 'Income against spending over 6, 12 or 24 months, by category.'],
      ['Insights', 'Notes on what changed in your spending, each with its working.'],
      ['Net worth', 'What you own, a house or a car included, minus what you owe.'],
      ['Reports', 'Monthly and yearly statements to print or save as PDF.'],
    ],
  },
] as const;

const RULES = [
  [
    'Transfers aren’t spending.',
    'Moving money between your own accounts, like paying off a card or topping up an e-wallet, never counts as income or spending.',
  ],
  [
    'Amounts are exact.',
    'Money is stored as exact decimals and every total is worked out on the server. Nothing is rounded until it’s shown.',
  ],
  [
    'Rates stay with each transaction.',
    `Spend in any of ${CURRENCY_COUNT} currencies. Each transaction is converted at the European Central Bank rate for its own date and keeps that rate, so past months don’t shift when rates move.`,
  ],
  [
    'Insights show their working.',
    'Insights come from fixed rules, not AI. Each one lists the figures behind it, and none appear until there’s enough history to compare.',
  ],
] as const;

const YOUR_DATA = [
  [
    'No bank login',
    'Add transactions by hand, or import the CSV your bank already gives you. Save the column mapping once and reuse it for that bank.',
  ],
  [
    'Everything exports',
    'Download your transactions as CSV for a spreadsheet, or every record you’ve created as one JSON file.',
  ],
  [
    'Kept apart',
    'Every record belongs to one account. The database checks this on every request, so one account can never read another’s records.',
  ],
] as const;

type StartDemo = ReturnType<typeof useStartDemo>;

/**
 * The demo and sign-up, or the way back in for someone already signed in.
 * Both groups share one demo request; an error shows under the group used.
 */
function EntryActions({
  signedIn,
  demo,
  place,
  pressed,
  onDemo,
  className,
}: {
  signedIn: boolean;
  demo: StartDemo;
  place: 'intro' | 'end';
  pressed: 'intro' | 'end' | null;
  onDemo: (place: 'intro' | 'end') => void;
  className?: string;
}) {
  const primaryDemo = place === 'intro';
  const tryDemo = (
    <Button
      variant={primaryDemo ? 'primary' : 'secondary'}
      isPending={demo.isPending && pressed === place}
      isDisabled={demo.isPending}
      onPress={() => onDemo(place)}
    >
      Try the demo
    </Button>
  );
  const signUp = (
    <ButtonLink href="/sign-up" variant={primaryDemo ? 'secondary' : 'primary'}>
      Create an account
    </ButtonLink>
  );
  return (
    <div className={className}>
      <div className="flex flex-wrap gap-3">
        {signedIn ? (
          <ButtonLink href="/app" variant="primary">
            Open Monvora
          </ButtonLink>
        ) : primaryDemo ? (
          <>
            {tryDemo}
            {signUp}
          </>
        ) : (
          <>
            {signUp}
            {tryDemo}
          </>
        )}
      </div>
      {demo.isError && pressed === place && (
        <InlineAlert tone="danger" title="Couldn’t open the demo" className="mt-4 max-w-md">
          {demo.error.message}
        </InlineAlert>
      )}
    </div>
  );
}

/** A section opens like a ledger page: a strong rule, then its heading. */
function Section({
  id,
  className,
  children,
}: {
  id: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="mx-auto max-w-6xl px-4 sm:px-8">
      <div className={cn('border-t border-line-strong pt-6 sm:pt-8', className)}>{children}</div>
    </section>
  );
}

/**
 * The public home page: what Monvora does, shown with the app's own views and
 * example figures, and the way in. Signed-in visitors get a link back to the app.
 */
export function LandingPage() {
  useDocumentTitle('Monvora: clarity for every financial decision');
  const { state } = useAuth();
  const demo = useStartDemo();
  const [pressed, setPressed] = useState<'intro' | 'end' | null>(null);
  // While the demo is being set up its session exists, but it isn't ready to open.
  const signedIn = state.status === 'signed_in' && !demo.isPending;
  const actions = {
    signedIn,
    demo,
    pressed,
    onDemo: (place: 'intro' | 'end') => {
      setPressed(place);
      demo.mutate();
    },
  };

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-8 sm:py-5">
        <Link
          href="/"
          aria-label="Monvora home"
          className="inline-flex py-2 outline-none data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-brand"
        >
          <Wordmark />
        </Link>
        <nav aria-label="Account" className="flex items-center gap-1 sm:gap-2">
          {signedIn ? (
            <ButtonLink href="/app" variant="primary">
              Open Monvora
            </ButtonLink>
          ) : (
            <>
              <ButtonLink href="/sign-in" variant="ghost" className="px-3">
                Sign in
              </ButtonLink>
              <ButtonLink href="/sign-up" variant="primary" className="px-3 sm:px-4">
                Create account
              </ButtonLink>
            </>
          )}
        </nav>
      </header>

      <main>
        <section
          aria-labelledby="intro-title"
          className="mx-auto grid max-w-6xl gap-12 px-4 pb-20 pt-10 sm:px-8 sm:pt-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] lg:items-center lg:gap-16 lg:pb-28 lg:pt-20"
        >
          <div>
            <h1
              id="intro-title"
              className="max-w-[13ch] text-balance text-[2.5rem] font-semibold leading-[1.05] tracking-[-0.025em] text-ink sm:text-[3.25rem] lg:text-[3.75rem]"
            >
              Clarity for every financial decision.
            </h1>
            <p className="mt-6 max-w-xl text-pretty text-[17px] leading-7 text-ink-muted">
              Monvora keeps your accounts, spending, budgets, goals, debts and net worth in one
              ledger, so you can see what came in, what went out, and what’s left. You record
              transactions yourself or import your bank’s CSV; Monvora never asks for your bank
              login.
            </p>
            <EntryActions {...actions} place="intro" className="mt-8" />
            {!signedIn && (
              <p className="mt-5 max-w-md text-pretty text-[13px] text-ink-muted">
                The demo opens straight away with six months of example data, no sign-up needed.
                It’s deleted after 24 hours.
              </p>
            )}
          </div>
          <MonthExample className="w-full max-w-xl lg:max-w-none" />
        </section>

        <Section id="contents-title" className="pb-20 lg:pb-28">
          <div className="grid gap-3 lg:grid-cols-12 lg:gap-8">
            <h2
              id="contents-title"
              className="text-balance text-2xl font-semibold tracking-tight text-ink sm:text-[1.75rem] lg:col-span-5"
            >
              What Monvora keeps track of
            </h2>
            <p className="max-w-xl text-pretty text-[15px] leading-6 text-ink-muted lg:col-span-6 lg:col-start-7">
              The app is arranged the way you’ll use it: your money as it stands, your plans for it,
              and what the numbers say over time.
            </p>
          </div>
          <div className="mt-10 grid gap-10 md:grid-cols-3 md:gap-8">
            {CONTENTS.map(({ group, items }) => (
              <div key={group}>
                <h3 className="border-b border-line-strong pb-2 text-[13px] font-semibold text-ink">
                  {group}
                </h3>
                <dl>
                  {items.map(([term, detail]) => (
                    <div key={term} className="border-b border-line py-3">
                      <dt className="font-medium text-ink">{term}</dt>
                      <dd className="mt-0.5 text-pretty text-ink-muted">{detail}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </Section>

        <Section id="rules-title" className="pb-20 lg:pb-28">
          <div className="grid gap-12 lg:grid-cols-12 lg:gap-8">
            <div className="lg:order-2 lg:col-span-5 lg:col-start-8">
              <h2
                id="rules-title"
                className="text-balance text-2xl font-semibold tracking-tight text-ink sm:text-[1.75rem]"
              >
                Numbers you can check
              </h2>
              <p className="mt-3 text-pretty text-[15px] leading-6 text-ink-muted">
                Monvora follows a few fixed rules, so a total means the same thing every month.
              </p>
              <dl className="mt-8 border-t border-line">
                {RULES.map(([rule, detail]) => (
                  <div key={rule} className="border-b border-line py-4">
                    <dt className="font-medium text-ink">{rule}</dt>
                    <dd className="mt-1 text-pretty text-ink-muted">{detail}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="grid max-w-xl content-start gap-6 lg:order-1 lg:col-span-6 lg:max-w-none">
              <LedgerExample />
              <InsightExample />
            </div>
          </div>
        </Section>

        <Section id="data-title" className="pb-20 lg:pb-28">
          <div className="grid gap-8 lg:grid-cols-12">
            <h2
              id="data-title"
              className="text-balance text-2xl font-semibold tracking-tight text-ink sm:text-[1.75rem] lg:col-span-4"
            >
              Your records stay yours
            </h2>
            <dl className="lg:col-span-8">
              {YOUR_DATA.map(([term, detail]) => (
                <div
                  key={term}
                  className="grid gap-1 border-b border-line py-4 first:pt-0 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-6"
                >
                  <dt className="font-medium text-ink">{term}</dt>
                  <dd className="max-w-xl text-pretty text-ink-muted">{detail}</dd>
                </div>
              ))}
            </dl>
          </div>
        </Section>

        <Section id="start-title" className="pb-20 lg:pb-24">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-xl">
              <h2
                id="start-title"
                className="text-balance text-2xl font-semibold tracking-tight text-ink sm:text-[1.75rem]"
              >
                Start with one account
              </h2>
              <p className="mt-3 text-pretty text-[15px] leading-6 text-ink-muted">
                Add your bank account or the cash in your wallet, record what comes in and goes out,
                and the overview and analytics fill in from there.
              </p>
            </div>
            <EntryActions {...actions} place="end" className="shrink-0" />
          </div>
        </Section>
      </main>

      <footer className="mx-auto max-w-6xl px-4 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-6 text-xs text-ink-muted">
          <span>© 2026 Monvora</span>
          {import.meta.env.DEV && (
            <span>
              Development: <TextLink href="/dev/ui">interface review sheet</TextLink>
            </span>
          )}
        </div>
      </footer>
    </div>
  );
}
