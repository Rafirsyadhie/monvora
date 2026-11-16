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

  it('keeps compact decimals before the suffix (chart axes)', () => {
    const parts = formatMoney('1200000000', 'IDR', { locale: 'en-ID', compact: true });
    expect(parts.fraction).toBe('');
    expect(parts.text).toMatch(/^Rp\s?1,2\s?B$/);
    expect(formatMoney('-2500000', 'USD', { locale: 'en-US', compact: true }).text).toBe('−$2.5M');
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

describe('formatMoney across currencies', () => {
  it('never shows two currencies with the same symbol', () => {
    const text = (currency: Parameters<typeof formatMoney>[1], locale = 'en-ID') =>
      formatMoney('12.99', currency, { locale }).text.replace(/\s/g, ' ');
    expect(text('IDR')).toBe('Rp 13');
    expect(text('USD')).toBe('US$12,99');
    expect(text('SGD')).toBe('SGD 12,99');
    expect(text('AUD')).toBe('A$12,99');
    expect(text('JPY')).toBe('JP¥13');
    expect(text('EUR')).toBe('€12,99');
    // In en-US the local dollar keeps its plain symbol.
    expect(text('USD', 'en-US')).toBe('$12.99');
    expect(text('SGD', 'en-US')).toBe('SGD 12.99');
  });
});
