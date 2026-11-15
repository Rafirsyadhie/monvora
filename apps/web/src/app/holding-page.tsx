import { Wordmark } from '@/components/brand/wordmark';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-provider';

/**
 * Temporary home page until the landing page (Phase 5). Offers the way in.
 */
export function HoldingPage() {
  const { state } = useAuth();
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-4">
      <Wordmark />
      <h1 className="mt-6 text-2xl font-semibold tracking-tight text-ink">
        Clarity for every financial decision.
      </h1>
      <p className="mt-2 text-[15px] leading-6 text-ink-muted">
        A personal finance workspace for your accounts, budgets, goals and net worth. Monvora is in
        development.
      </p>
      <div className="mt-6 flex flex-wrap gap-2">
        {state.status === 'signed_in' ? (
          <ButtonLink href="/app" variant="primary">
            Open Monvora
          </ButtonLink>
        ) : (
          <>
            <ButtonLink href="/sign-up" variant="primary">
              Create account
            </ButtonLink>
            <ButtonLink href="/sign-in" variant="secondary">
              Sign in
            </ButtonLink>
          </>
        )}
      </div>
      {import.meta.env.DEV && (
        <p className="mt-10 text-[13px] text-ink-muted">
          Development: <TextLink href="/dev/ui">interface review sheet</TextLink>
        </p>
      )}
    </main>
  );
}
