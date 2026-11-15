import { describe, expect, it } from 'vitest';
import { describeAuthError } from './auth-errors';
import { parseConfirmParams } from './confirm-params';
import { safeNext } from './redirect';
import {
  fieldErrors,
  passwordChecks,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
} from './schemas';

describe('safeNext (open-redirect protection)', () => {
  it.each([
    ['/app', '/app'],
    ['/app/transactions?month=2026-11', '/app/transactions?month=2026-11'],
    ['/app#budgets', '/app#budgets'],
  ])('keeps same-site path %s', (input, expected) => {
    expect(safeNext(input)).toBe(expected);
  });

  it.each([
    null,
    '',
    'app',
    '//evil.example',
    '/\\evil.example',
    '\\\\evil.example',
    'https://evil.example/app',
    'javascript:alert(1)',
    '/%0d%0aSet-Cookie:x',
    '/%2F/evil.example',
    '/%5Cevil.example',
    '/%E0%A4%A',
    '/app\n',
    '/sign-in',
    '/sign-up?next=/app',
    '/auth/confirm',
    '/reset-password',
  ])('falls back to /app for %j', (input) => {
    expect(safeNext(input)).toBe('/app');
  });
});

describe('describeAuthError', () => {
  it('maps wrong credentials without blaming one field', () => {
    expect(describeAuthError({ code: 'invalid_credentials', status: 400 })).toMatchObject({
      kind: 'credentials',
      title: 'That email and password don’t match.',
    });
  });

  it('recognises unconfirmed emails so the screen can offer a resend', () => {
    expect(describeAuthError({ code: 'email_not_confirmed' }).kind).toBe('unconfirmed');
  });

  it('treats network failures separately from server errors', () => {
    expect(describeAuthError({ name: 'AuthRetryableFetchError', status: 0 }).kind).toBe('network');
  });

  it('distinguishes email and request rate limits', () => {
    expect(describeAuthError({ code: 'over_email_send_rate_limit' }).title).toMatch(/emails/);
    expect(describeAuthError({ code: 'over_request_rate_limit' }).title).toMatch(/attempts/);
  });

  it('treats expired and cross-device links as invalid links', () => {
    for (const code of ['otp_expired', 'flow_state_not_found', 'bad_code_verifier']) {
      expect(describeAuthError({ code }).kind).toBe('link_invalid');
    }
  });

  it('explains PKCE links opened in another browser', () => {
    expect(describeAuthError({ name: 'AuthPKCEGrantCodeExchangeError' })).toMatchObject({
      kind: 'link_invalid',
      title: 'This link was opened in a different browser.',
    });
  });

  it('never echoes unknown server text', () => {
    const failure = describeAuthError({
      code: 'something_new',
      message: 'Internal db at 10.0.0.3',
    });
    expect(failure.kind).toBe('unknown');
    expect(JSON.stringify(failure)).not.toContain('10.0.0.3');
  });
});

describe('parseConfirmParams', () => {
  it('reads Monvora token-hash links', () => {
    expect(parseConfirmParams('?token_hash=abc&type=email', '')).toEqual({
      kind: 'otp',
      tokenHash: 'abc',
      type: 'email',
    });
    expect(parseConfirmParams('?token_hash=xyz&type=recovery', '')).toMatchObject({
      type: 'recovery',
    });
  });

  it('reads default PKCE links', () => {
    expect(parseConfirmParams('?code=123', '')).toEqual({ kind: 'code', code: '123' });
  });

  it('surfaces errors Supabase returns in the hash', () => {
    expect(
      parseConfirmParams(
        '',
        '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid',
      ),
    ).toEqual({ kind: 'error', code: 'otp_expired', description: 'Email link is invalid' });
  });

  it('rejects link types Monvora does not send', () => {
    expect(parseConfirmParams('?token_hash=abc&type=invite', '').kind).toBe('error');
  });

  it('reports a link with nothing usable', () => {
    expect(parseConfirmParams('', '').kind).toBe('missing');
  });
});

describe('auth form schemas', () => {
  it('trims and validates email', () => {
    expect(signInSchema.parse({ email: '  rina@example.com ', password: 'x' }).email).toBe(
      'rina@example.com',
    );
    const result = signInSchema.safeParse({ email: 'rina@', password: '' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldErrors(result.error)).toEqual({
        email: 'Enter a valid email address, like name@example.com.',
        password: 'Enter your password.',
      });
    }
  });

  it.each([
    ['short1', 'Use at least 8 characters.'],
    ['onlyletters', 'Include at least one number.'],
    ['12345678', 'Include at least one letter.'],
    ['a1'.repeat(37), 'Use 72 characters or fewer.'],
  ])('rejects new password %j', (password, message) => {
    const result = signUpSchema.safeParse({ email: 'a@b.co', password });
    expect(result.success).toBe(false);
    if (!result.success) expect(fieldErrors(result.error).password).toBe(message);
  });

  it('accepts letters and numbers beyond ASCII', () => {
    expect(signUpSchema.safeParse({ email: 'a@b.co', password: 'kataSandi2026' }).success).toBe(
      true,
    );
  });

  it('requires the reset confirmation to match', () => {
    const result = resetPasswordSchema.safeParse({
      password: 'monvora2026',
      confirmPassword: 'monvora2025',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldErrors(result.error).confirmPassword).toBe('The passwords don’t match.');
    }
  });

  it('reports the live password checklist', () => {
    expect(passwordChecks('abc')).toEqual({ length: false, letterAndNumber: false });
    expect(passwordChecks('monvora2026')).toEqual({ length: true, letterAndNumber: true });
  });
});
