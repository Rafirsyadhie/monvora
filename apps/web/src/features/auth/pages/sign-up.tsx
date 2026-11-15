import { useState, type FormEvent } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { useSearchParams } from 'react-router';
import { Button, TextLink } from '@/components/ui/button';
import { InlineAlert } from '@/components/ui/feedback';
import { TextField } from '@/components/ui/field';
import { PasswordField } from '@/components/ui/password-field';
import { authRedirectUrl, requireSupabase } from '@/lib/supabase';
import { describeAuthError, type AuthFailure } from '../auth-errors';
import { AuthHeading, AuthLayout } from '../components/auth-layout';
import { PasswordRequirements } from '../components/password-requirements';
import { ResendConfirmation } from '../components/resend-confirmation';
import { fieldErrors, signUpSchema } from '../schemas';
import { useFormErrors } from '@/lib/use-form-errors';
import { ValidatedForm } from '@/components/ui/validated-form';

export function SignUpPage() {
  const [params] = useSearchParams();
  const { formRef, errors, setErrors, onFieldInput } = useFormErrors();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [failure, setFailure] = useState<AuthFailure | null>(null);
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const nextParam = params.get('next');
  const signInHref = nextParam ? `/sign-in?next=${encodeURIComponent(nextParam)}` : '/sign-in';

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFailure(null);
    const parsed = signUpSchema.safeParse({ email, password });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setPending(true);
    const { data, error } = await requireSupabase().auth.signUp({
      ...parsed.data,
      options: { emailRedirectTo: authRedirectUrl() },
    });
    if (error) {
      setPending(false);
      setFailure(describeAuthError(error));
      return;
    }
    if (!data.session) {
      // Email confirmation is on. The same screen shows whether or not the
      // address was already registered, so sign-up can't be used to probe
      // which emails have accounts.
      setPending(false);
      setSentTo(parsed.data.email);
    }
    // With a session (confirmation off), the session event moves the visitor on.
  }

  if (sentTo) {
    return (
      <AuthLayout>
        <AuthHeading title="Check your inbox">
          We sent a confirmation link to <span className="font-medium text-ink">{sentTo}</span>.
          Open it to finish creating your account.
        </AuthHeading>
        <ul className="flex flex-col gap-2 border-y border-line py-4 text-ink-muted">
          <li>The link works once and expires after a while.</li>
          <li>Nothing after a few minutes? Check your spam folder, then resend.</li>
        </ul>
        <div className="mt-5">
          <ResendConfirmation email={sentTo} />
        </div>
        <p className="mt-8 text-ink-muted">
          Wrong address?{' '}
          <AriaButton
            onPress={() => {
              setSentTo(null);
              setPassword('');
            }}
            className="font-medium text-brand underline-offset-4 outline-none data-hovered:underline data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-brand"
          >
            Use a different email
          </AriaButton>
        </p>
        <p className="mt-2 text-ink-muted">
          Already confirmed? <TextLink href={signInHref}>Sign in</TextLink>
        </p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <AuthHeading title="Create your account">
        Free while Monvora is in development. No bank login needed.
      </AuthHeading>

      <ValidatedForm
        formRef={formRef}
        errors={errors}
        onFieldInput={onFieldInput}
        onSubmit={onSubmit}
      >
        <TextField
          name="email"
          type="email"
          label="Email"
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={setEmail}
          isRequired
        />
        <PasswordField
          name="password"
          label="Password"
          autoComplete="new-password"
          value={password}
          onChange={setPassword}
          isRequired
        >
          <PasswordRequirements password={password} />
        </PasswordField>

        {failure && (
          <InlineAlert tone="danger" title={failure.title}>
            {failure.detail}
          </InlineAlert>
        )}

        <Button type="submit" variant="primary" isPending={pending} className="mt-2 w-full">
          Create account
        </Button>
      </ValidatedForm>

      <p className="mt-6 text-ink-muted">
        Already have an account? <TextLink href={signInHref}>Sign in</TextLink>
      </p>
    </AuthLayout>
  );
}
