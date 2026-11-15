import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LogOut, RotateCw } from 'lucide-react';
import { useLocation } from 'react-router';
import type { MeResponse } from '@monvora/shared';
import { Wordmark } from '@/components/brand/wordmark';
import { Button } from '@/components/ui/button';
import { InlineAlert, Skeleton, Tag } from '@/components/ui/feedback';
import { MoneyText } from '@/components/money/money-text';
import { ApiError, apiFetch } from '@/lib/api';
import { readClientEnv } from '@/lib/env';
import { useAuth, useSession } from '@/features/auth/auth-provider';

const NOTICES: Record<string, string> = {
  'email-confirmed': 'Email confirmed. Welcome to Monvora.',
  'password-updated': 'Your password has been updated.',
};

/**
 * Signed-in landing for Phase 1. The workspace (Overview, accounts,
 * transactions) arrives in Phase 2; this page proves the full path:
 * session → API → database, and shows the profile defaults it created.
 */
export function WorkspaceHome() {
  const session = useSession();
  const { signOut } = useAuth();
  const location = useLocation();
  const [signingOut, setSigningOut] = useState(false);
  const notice = NOTICES[(location.state as { notice?: string } | null)?.notice ?? ''];

  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => apiFetch<MeResponse>('/api/me'),
  });

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Wordmark />
          <div className="flex min-w-0 items-center gap-3">
            <span className="truncate text-[13px] text-ink-muted max-sm:hidden">
              {session.user.email}
            </span>
            <Button
              variant="ghost"
              size="sm"
              isPending={signingOut}
              onPress={async () => {
                setSigningOut(true);
                await signOut();
              }}
            >
              <LogOut aria-hidden className="size-4" strokeWidth={1.75} />
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        {notice && <InlineAlert tone="success" title={notice} className="mb-8" />}

        {me.isPending && (
          <div aria-busy="true" aria-label="Loading your profile" className="flex flex-col gap-3">
            <Skeleton className="h-7 w-64" />
            <Skeleton className="h-4 w-full max-w-md" />
            <div className="mt-6 flex flex-col gap-3">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-4 w-full" />
              ))}
            </div>
          </div>
        )}

        {me.isError && (
          <ProfileError
            error={me.error}
            onRetry={() => void me.refetch()}
            retrying={me.isFetching}
          />
        )}

        {me.data && (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold tracking-tight text-ink">Welcome to Monvora</h1>
              {me.data.profile.isDemo && <Tag tone="brand">Demo</Tag>}
            </div>
            <p className="mt-2 max-w-xl text-[15px] leading-6 text-ink-muted">
              Your account is ready. Accounts, transactions and budgets arrive in the next build
              phase, and you’ll choose these preferences during onboarding.
            </p>

            <dl className="mt-8 border-t border-line-strong">
              <Row label="Signed in as">{session.user.email}</Row>
              <Row label="Base currency">{me.data.profile.baseCurrency}</Row>
              <Row label="Number format">
                <MoneyText
                  amount="1250000"
                  currency={me.data.profile.baseCurrency}
                  locale={me.data.profile.numberLocale}
                />
              </Row>
              <Row label="Time zone">{me.data.profile.timezone}</Row>
              <Row label="Budget alerts">
                At {me.data.preferences.budgetAlertThreshold}% of a limit
              </Row>
            </dl>
          </>
        )}
      </main>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-3">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="min-w-0 truncate text-right font-medium text-ink">{children}</dd>
    </div>
  );
}

function ProfileError({
  error,
  onRetry,
  retrying,
}: {
  error: Error;
  onRetry: () => void;
  retrying: boolean;
}) {
  const env = readClientEnv();
  const network = error instanceof ApiError && error.code === 'NETWORK_ERROR';
  const detail =
    network && import.meta.env.DEV && env.ok
      ? `The API at ${env.env.apiUrl} didn’t answer. Is npm run dev:api running?`
      : error.message;
  return (
    <InlineAlert
      tone="danger"
      title="Couldn’t load your profile"
      action={
        <Button size="sm" variant="secondary" onPress={onRetry} isPending={retrying}>
          <RotateCw aria-hidden className="size-3.5" strokeWidth={2} />
          Retry
        </Button>
      }
    >
      {detail}
      {error instanceof ApiError && error.requestId && (
        <span className="mt-1 block text-xs">Reference: {error.requestId}</span>
      )}
    </InlineAlert>
  );
}
