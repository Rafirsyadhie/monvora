import { ShieldCheck } from 'lucide-react';
import { Link } from 'react-aria-components';
import { Wordmark } from '@/components/brand/wordmark';
import { InlineAlert } from '@/components/ui/feedback';
import { useAuth } from '../auth-provider';
import { useDocumentTitle } from '@/lib/document-title';

const LEDGER = [
  ['Accounts', 'Cash, bank and e-wallets side by side'],
  ['Transactions', 'Income, spending and transfers, kept apart'],
  ['Budgets', 'A pace line shows where the month is heading'],
  ['Goals and debts', 'What you’re building, and what you owe'],
  ['Net worth', 'What you own, minus what you owe'],
] as const;

/**
 * Two-column frame for every auth screen: the form on paper, and on wide
 * screens a statement of what Monvora does. No sample numbers here: this
 * page must not look like anyone's real money.
 */
export function AuthLayout({ children }: { children: React.ReactNode }) {
  const { state } = useAuth();
  return (
    <div className="grid min-h-dvh bg-canvas lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex flex-col px-4 py-5 sm:px-10 sm:py-8">
        <header>
          <Link
            href="/"
            aria-label="Monvora home"
            className="inline-flex outline-none data-focus-visible:outline-2 data-focus-visible:outline-offset-4 data-focus-visible:outline-brand"
          >
            <Wordmark />
          </Link>
        </header>
        <main className="flex flex-1 items-center justify-center py-12">
          <div className="w-full max-w-sm">
            {state.status === 'unconfigured' ? <UnconfiguredNotice /> : children}
          </div>
        </main>
        <footer className="text-xs text-ink-muted">© 2026 Monvora</footer>
      </div>

      <aside
        aria-label="About Monvora"
        className="relative hidden overflow-hidden bg-rail lg:flex lg:items-center lg:justify-center lg:px-12"
      >
        {/* Ledger rules, faint, behind the statement. */}
        <div
          aria-hidden
          className="ledger-lines rail-ledger pointer-events-none absolute inset-0"
        />
        <div className="relative w-full max-w-md">
          <p className="display text-balance text-[2.5rem] leading-[1.1] text-rail-ink">
            Clarity for every financial decision.
          </p>
          <p className="mt-3 text-[15px] leading-6 text-rail-muted">
            A private ledger for your money: what came in, what went out, and what’s left.
          </p>
          <dl className="mt-8 border-t border-rail-line">
            {LEDGER.map(([term, detail]) => (
              <div
                key={term}
                className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-4 border-b border-rail-line py-3"
              >
                <dt className="font-medium text-rail-ink">{term}</dt>
                <dd className="text-rail-muted">{detail}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-6 flex gap-2.5 text-[13px] text-rail-muted">
            <ShieldCheck
              aria-hidden
              className="mt-px size-4 shrink-0 text-rail-accent"
              strokeWidth={1.75}
            />
            Monvora never asks for your bank login. You add transactions yourself or import a CSV.
          </p>
        </div>
      </aside>
    </div>
  );
}

function UnconfiguredNotice() {
  return import.meta.env.DEV ? (
    <InlineAlert tone="warning" title="Monvora isn’t connected to Supabase yet">
      Copy <code className="text-ink">apps/web/.env.example</code> to{' '}
      <code className="text-ink">apps/web/.env.local</code>, add your project URL and publishable
      key, then restart <code className="text-ink">npm run dev:web</code>.
    </InlineAlert>
  ) : (
    <InlineAlert tone="warning" title="Sign-in is unavailable right now">
      Please try again later.
    </InlineAlert>
  );
}

/** Page heading used at the top of every auth form. */
export function AuthHeading({ title, children }: { title: string; children?: React.ReactNode }) {
  useDocumentTitle(title);
  return (
    <div className="mb-8">
      <h1 className="display text-balance text-[30px] leading-[1.15] text-ink">{title}</h1>
      {children && (
        <p className="mt-1.5 text-pretty text-[15px] leading-6 text-ink-muted">{children}</p>
      )}
    </div>
  );
}
