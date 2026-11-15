import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Button, ButtonLink } from '@/components/ui/button';
import { InlineAlert } from '@/components/ui/feedback';
import { PasswordField } from '@/components/ui/password-field';
import { requireSupabase } from '@/lib/supabase';
import { describeAuthError, type AuthFailure } from '../auth-errors';
import { useAuth } from '../auth-provider';
import { AuthHeading, AuthLayout } from '../components/auth-layout';
import { PasswordRequirements } from '../components/password-requirements';
import { AuthSplash } from '../guards';
import { fieldErrors, resetPasswordSchema } from '../schemas';
import { useFormErrors } from '@/lib/use-form-errors';
import { ValidatedForm } from '@/components/ui/validated-form';

/** Reached from the reset email via /auth/confirm, which signs the user in first. */
export function ResetPasswordPage() {
  const { state } = useAuth();
  const navigate = useNavigate();
  const { formRef, errors, setErrors, onFieldInput } = useFormErrors();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [failure, setFailure] = useState<AuthFailure | null>(null);
  const [pending, setPending] = useState(false);

  if (state.status === 'loading') return <AuthSplash />;

  if (state.status !== 'signed_in') {
    return (
      <AuthLayout>
        <AuthHeading title="Open the link from your email">
          To choose a new password, use the reset link we emailed you. Links work once.
        </AuthHeading>
        <ButtonLink href="/forgot-password" variant="primary" className="w-full">
          Send a new reset link
        </ButtonLink>
      </AuthLayout>
    );
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFailure(null);
    const parsed = resetPasswordSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setPending(true);
    const { error } = await requireSupabase().auth.updateUser({ password: parsed.data.password });
    setPending(false);
    if (error) {
      setFailure(describeAuthError(error));
      return;
    }
    navigate('/app', { replace: true, state: { notice: 'password-updated' } });
  }

  return (
    <AuthLayout>
      <AuthHeading title="Choose a new password">
        For <span className="font-medium text-ink">{state.session.user.email}</span>.
      </AuthHeading>
      <ValidatedForm
        formRef={formRef}
        errors={errors}
        onFieldInput={onFieldInput}
        onSubmit={onSubmit}
      >
        <PasswordField
          name="password"
          label="New password"
          autoComplete="new-password"
          value={password}
          onChange={setPassword}
          isRequired
        >
          <PasswordRequirements password={password} />
        </PasswordField>
        <PasswordField
          name="confirmPassword"
          label="Confirm new password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={setConfirmPassword}
          isRequired
        />
        {failure && (
          <InlineAlert tone="danger" title={failure.title}>
            {failure.detail}
          </InlineAlert>
        )}
        <Button type="submit" variant="primary" isPending={pending} className="mt-2 w-full">
          Save new password
        </Button>
      </ValidatedForm>
    </AuthLayout>
  );
}
