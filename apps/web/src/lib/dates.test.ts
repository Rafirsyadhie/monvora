import { describe, expect, it } from 'vitest';
import { formatShortRange } from './dates';

describe('formatShortRange', () => {
  it('leaves out the year when the range is in this one', () => {
    const text = formatShortRange('2026-10-01', '2026-10-18', 'en-GB', '2026-11-18');
    expect(text).toMatch(/^1\s*–\s*18 Oct$/);
  });

  it('keeps the year when the range is in another', () => {
    const text = formatShortRange('2025-12-01', '2026-01-03', 'en-GB', '2026-11-18');
    expect(text).toContain('2025');
    expect(text).toContain('2026');
  });

  it('shows a single day once', () => {
    expect(formatShortRange('2026-10-01', '2026-10-01', 'en-GB', '2026-11-18')).toBe('1 Oct');
  });
});
