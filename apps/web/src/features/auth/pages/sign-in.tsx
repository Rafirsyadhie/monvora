import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { Button, TextLink } from '@/components/ui/button';
import { InlineAlert } from '@/components/ui/feedback';
import { TextField } from '@/components/ui/field';
import { PasswordField } from '@/components/ui/password-field';
import { requireSupabase } from '@/lib/supabase';
import { describeAuthError, type AuthFailure } from '../auth-errors';
import { AuthHeading, AuthLayout } from '../components/auth-layout';
import { ResendConfirmation } from '../components/resend-confirmation';
import { fieldErrors, signInSchema } from '../schemas';
import { useFormErrors } from '@/lib/use-form-errors';
import { ValidatedForm } from '@/components/ui/validated-form';

export function SignInPage() {
  const [params] = useSearchParams();
  const { formRef, errors, setErrors, onFieldInput } = useFormErrors();
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [failure, setFailure] = useState<AuthFailure | null>(null);
  const [pending, setPending] = useState(false);
  const nextParam = params.get('next');
  const signUpHref = nextParam ? `/sign-up?next=${encodeURIComponent(nextParam)}` : '/sign-up';

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFailure(null);
    const parsed = signInSchema.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setPending(true);
    const { error } = await requireSupabase().auth.signInWithPassword(parsed.data);
    if (error) {
      setPending(false);
      setFailure(describeAuthError(error));
    }
    // On success the session event moves the visitor on (see RedirectIfSignedIn).
  }

  return (
    <AuthLayout>
      <AuthHeading title="Sign in to Monvora">Welcome back.</AuthHeading>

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
          autoComplete="current-password"
          isRequired
          labelAction={<TextLink href="/forgot-password">Forgot password?</TextLink>}
        />

        {failure && (
          <InlineAlert tone="danger" title={failure.title}>
            {failure.detail}
            {failure.kind === 'unconfirmed' && email && (
              <div className="mt-3">
                <ResendConfirmation email={email.trim()} />
              </div>
            )}
          </InlineAlert>
        )}

        <Button type="submit" variant="primary" isPending={pending} className="mt-2 w-full">
          Sign in
        </Button>
      </ValidatedForm>

      <p className="mt-6 text-ink-muted">
        New to Monvora? <TextLink href={signUpHref}>Create an account</TextLink>
      </p>
    </AuthLayout>
  );
}
