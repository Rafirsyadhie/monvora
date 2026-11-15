import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { authRedirectUrl, requireSupabase } from '@/lib/supabase';
import { describeAuthError } from '../auth-errors';

const COOLDOWN_SECONDS = 60;

/** Sends the sign-up confirmation email again, with a cooldown against repeat clicks. */
export function ResendConfirmation({ email }: { email: string }) {
  const [pending, setPending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function resend() {
    setPending(true);
    setMessage(null);
    const { error } = await requireSupabase().auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: authRedirectUrl() },
    });
    setPending(false);
    if (error) {
      const failure = describeAuthError(error);
      setMessage({ tone: 'error', text: failure.detail ?? failure.title });
    } else {
      setCooldown(COOLDOWN_SECONDS);
      setMessage({ tone: 'ok', text: 'Sent. It can take a minute to arrive.' });
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Button
        size="sm"
        variant="secondary"
        onPress={resend}
        isPending={pending}
        isDisabled={cooldown > 0}
      >
        {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend email'}
      </Button>
      <span
        role="status"
        className={message?.tone === 'error' ? 'text-xs text-negative' : 'text-xs text-ink-muted'}
      >
        {message?.text}
      </span>
    </div>
  );
}
