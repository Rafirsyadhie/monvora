import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { getSupabase } from '@/lib/supabase';
import { describeAuthError, type AuthFailure } from '../auth-errors';
import { AuthHeading, AuthLayout } from '../components/auth-layout';
import { parseConfirmParams } from '../confirm-params';

type Outcome = { failure: AuthFailure; recovery: boolean } | null;

/**
 * Landing page for links in Monvora emails (sign-up confirmation and password
 * reset). Verifies the token once, then moves on with history replaced so
 * Back never re-submits a spent link.
 */
export function ConfirmPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [outcome, setOutcome] = useState<Outcome>(null);
  const started = useRef(false);

  useEffect(() => {
    // Tokens are single-use: guard against React's development double-invoke.
    if (started.current) return;
    started.current = true;
    const supabase = getSupabase();
    if (!supabase) return;
    const request = parseConfirmParams(location.search, location.hash);

    void (async () => {
      if (request.kind === 'otp') {
        const recovery = request.type === 'recovery';
        const { error } = await supabase.auth.verifyOtp({
          token_hash: request.tokenHash,
          type: request.type,
        });
        if (error) return setOutcome({ failure: describeAuthError(error), recovery });
        if (recovery) navigate('/reset-password', { replace: true });
        else navigate('/app', { replace: true, state: { notice: 'email-confirmed' } });
      } else if (request.kind === 'code') {
        const { error } = await supabase.auth.exchangeCodeForSession(request.code);
        if (error) return setOutcome({ failure: describeAuthError(error), recovery: false });
        navigate('/app', { replace: true, state: { notice: 'email-confirmed' } });
      } else if (request.kind === 'error') {
        setOutcome({
          failure: describeAuthError({ code: request.code ?? undefined }),
          recovery: false,
        });
      } else {
        setOutcome({
          failure: {
            kind: 'link_invalid',
            title: 'This link is incomplete.',
            detail: 'Open the link straight from the email, or request a new one.',
          },
          recovery: false,
        });
      }
    })();
  }, [location.search, location.hash, navigate]);

  if (!outcome) {
    return (
      <AuthLayout>
        <div role="status" className="flex items-center gap-3 text-ink-muted">
          <Spinner className="text-brand" />
          Checking your link…
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <AuthHeading title={outcome.failure.title}>{outcome.failure.detail}</AuthHeading>
      {outcome.recovery ? (
        <ButtonLink href="/forgot-password" variant="primary" className="w-full">
          Send a new reset link
        </ButtonLink>
      ) : (
        <ButtonLink href="/sign-in" variant="primary" className="w-full">
          Go to sign in
        </ButtonLink>
      )}
      <p className="mt-6 text-ink-muted">
        {outcome.recovery ? (
          <>
            Remembered your password? <TextLink href="/sign-in">Sign in</TextLink>
          </>
        ) : (
          'If your email isn’t confirmed yet, signing in will offer to send a new link.'
        )}
      </p>
    </AuthLayout>
  );
}
