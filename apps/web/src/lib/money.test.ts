import { describe, expect, it } from 'vitest';
import { formatMoney, signOf } from './money';

describe('formatMoney', () => {
  // Intl keeps the symbol and amount together with a no-break space (U+00A0).
  it('formats Rupiah without decimals in en-ID', () => {
    expect(formatMoney('1250000', 'IDR').text).toBe('Rp 1.250.000');
  });

  it('uses a true minus sign for negatives', () => {
    const parts = formatMoney('-125000', 'IDR');
    expect(parts.sign).toBe('−');
    expect(parts.text).toBe('−Rp 125.000');
  });

  it('shows + for inflows when asked, never for zero', () => {
    expect(formatMoney('8500000', 'IDR', { sign: 'always' }).sign).toBe('+');
    expect(formatMoney('0', 'IDR', { sign: 'always' }).sign).toBe('');
  });

  it('splits the fraction so it can be de-emphasised', () => {
    const parts = formatMoney('1234.5', 'USD', { locale: 'en-US' });
    expect(parts.body).toBe('$1,234');
    expect(parts.fraction).toBe('.50');
  });

  it('formats beyond float precision exactly', () => {
    expect(formatMoney('999999999999999.99', 'USD', { locale: 'en-US' }).text).toBe(
      '$999,999,999,999,999.99',
    );
  });
});

describe('signOf', () => {
  it.each([
    ['0', 0],
    ['0.0000', 0],
    ['-0.00', 0],
    ['12.5', 1],
    ['-0.0001', -1],
  ] as const)('%s → %d', (input, expected) => {
    expect(signOf(input)).toBe(expected);
  });
});
