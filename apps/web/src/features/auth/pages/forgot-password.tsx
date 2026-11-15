import { useState, type FormEvent } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { Button, TextLink } from '@/components/ui/button';
import { InlineAlert } from '@/components/ui/feedback';
import { TextField } from '@/components/ui/field';
import { authRedirectUrl, requireSupabase } from '@/lib/supabase';
import { describeAuthError, type AuthFailure } from '../auth-errors';
import { AuthHeading, AuthLayout } from '../components/auth-layout';
import { fieldErrors, forgotPasswordSchema } from '../schemas';
import { useFormErrors } from '@/lib/use-form-errors';
import { ValidatedForm } from '@/components/ui/validated-form';

export function ForgotPasswordPage() {
  const { formRef, errors, setErrors, onFieldInput } = useFormErrors();
  const [email, setEmail] = useState('');
  const [failure, setFailure] = useState<AuthFailure | null>(null);
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFailure(null);
    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setPending(true);
    const { error } = await requireSupabase().auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: authRedirectUrl(),
    });
    setPending(false);
    if (error) setFailure(describeAuthError(error));
    else setSentTo(parsed.data.email);
  }

  if (sentTo) {
    return (
      <AuthLayout>
        <AuthHeading title="Check your inbox">
          If an account exists for <span className="font-medium text-ink">{sentTo}</span>, we’ve
          sent a link to choose a new password.
        </AuthHeading>
        <p className="border-y border-line py-4 text-ink-muted">
          The link works once. Nothing after a few minutes? Check your spam folder.
        </p>
        <p className="mt-8 text-ink-muted">
          <AriaButton
            onPress={() => setSentTo(null)}
            className="font-medium text-brand underline-offset-4 outline-none data-hovered:underline data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-brand"
          >
            Send it again
          </AriaButton>{' '}
          or <TextLink href="/sign-in">go back to sign in</TextLink>
        </p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <AuthHeading title="Reset your password">
        Enter the email you signed up with and we’ll send you a link.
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
        {failure && (
          <InlineAlert tone="danger" title={failure.title}>
            {failure.detail}
          </InlineAlert>
        )}
        <Button type="submit" variant="primary" isPending={pending} className="mt-2 w-full">
          Send reset link
        </Button>
      </ValidatedForm>
      <p className="mt-6 text-ink-muted">
        Remembered it? <TextLink href="/sign-in">Sign in</TextLink>
      </p>
    </AuthLayout>
  );
}
