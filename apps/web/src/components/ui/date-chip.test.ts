import { describe, expect, it } from 'vitest';
import { chipTone, daysUntil, SOON_DAYS } from './date-chip';

describe('daysUntil', () => {
  it('counts whole calendar days, across months and years', () => {
    expect(daysUntil('2026-11-18', '2026-11-18')).toBe(0);
    expect(daysUntil('2026-11-18', '2026-11-20')).toBe(2);
    expect(daysUntil('2026-11-30', '2026-12-01')).toBe(1);
    expect(daysUntil('2026-12-31', '2027-01-01')).toBe(1);
    expect(daysUntil('2026-11-18', '2026-11-17')).toBe(-1);
  });
});

describe('chipTone', () => {
  it('marks today up to SOON_DAYS ahead as soon, and nothing past or later', () => {
    expect(SOON_DAYS).toBe(3);
    expect(chipTone('2026-11-18', '2026-11-18')).toBe('soon');
    expect(chipTone('2026-11-18', '2026-11-21')).toBe('soon');
    expect(chipTone('2026-11-18', '2026-11-22')).toBe('plain');
    expect(chipTone('2026-11-18', '2026-11-17')).toBe('plain');
  });
});
