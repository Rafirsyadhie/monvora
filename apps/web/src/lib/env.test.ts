import { describe, expect, it } from 'vitest';
import { readClientEnv } from './env';

const base = {
  VITE_SUPABASE_URL: 'https://abcd1234.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_key_value',
};

describe('readClientEnv', () => {
  it('treats a missing or empty API URL as same-origin (production)', () => {
    for (const source of [base, { ...base, VITE_API_URL: '' }]) {
      const result = readClientEnv(source);
      expect(result.ok && result.env.apiUrl).toBe('');
    }
  });

  it('keeps a separate API origin for local development, without a trailing slash', () => {
    const result = readClientEnv({ ...base, VITE_API_URL: 'http://localhost:4000/' });
    expect(result.ok && result.env.apiUrl).toBe('http://localhost:4000');
  });

  it('reports which values are missing instead of throwing', () => {
    const result = readClientEnv({ VITE_API_URL: 'not a url' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.problems).toEqual(
        expect.arrayContaining([
          'VITE_SUPABASE_URL',
          'VITE_SUPABASE_PUBLISHABLE_KEY',
          'VITE_API_URL',
        ]),
      );
    }
  });
});
