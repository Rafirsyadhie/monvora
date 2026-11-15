import { Link } from 'react-router';

/**
 * Temporary root page while Phase 1 is in progress. Replaced by the landing
 * page (Phase 5) and the authenticated app shell (Phase 1, after design review).
 */
export function HoldingPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-4">
      <p className="flex items-center gap-2 text-[15px] font-semibold tracking-tight text-ink">
        <span aria-hidden className="size-2.5 bg-brand" />
        Monvora
      </p>
      <h1 className="mt-6 text-2xl font-semibold tracking-tight text-ink">
        Clarity for every financial decision.
      </h1>
      <p className="mt-2 text-ink-muted">
        Monvora is being built. There is nothing to sign in to yet.
      </p>
      {import.meta.env.DEV && (
        <Link
          to="/dev/ui"
          className="mt-6 text-sm font-medium text-brand underline-offset-4 hover:underline"
        >
          Open the interface review sheet
        </Link>
      )}
    </main>
  );
}
