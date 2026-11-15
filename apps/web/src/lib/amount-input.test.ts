import { describe, expect, it } from 'vitest';
import { formatAmountForInput, parseAmountInput } from './amount-input';

const idr = { locale: 'en-ID', currency: 'IDR' as const };
const usd = { locale: 'en-US', currency: 'USD' as const };

describe('parseAmountInput (en-ID, dot groups)', () => {
  it.each([
    ['1250000', '1250000'],
    ['1.250.000', '1250000'],
    ['1.250.000,50', '1250000.5'],
    ['Rp 1.250.000', '1250000'],
    ['IDR1.250.000', '1250000'],
    ['  75.000 ', '75000'],
    ['0', '0'],
    ['007', '7'],
    ['999.999.999.999.999', '999999999999999'],
  ])('%j → %s', (input, expected) => {
    expect(parseAmountInput(input, idr)).toEqual({ ok: true, value: expected });
  });

  it.each([
    ['1.5', /separators/],
    ['12.50', /separators/],
    ['1.25.000', /separators/],
    ['1,250,000', /at most 2 decimals|separators|digits/],
    ['1.250,505', /at most 2 decimals/],
    ['abc', /digits/],
    ['', /Enter an amount/],
    ['-5000', /positive/],
    ['1.000.000.000.000.000', /too large/],
  ])('rejects %j', (input, message) => {
    const result = parseAmountInput(input, idr);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(message);
  });
});

describe('parseAmountInput (en-US, comma groups)', () => {
  it('reads commas as thousands and a dot as decimals', () => {
    expect(parseAmountInput('1,250,000.50', usd)).toEqual({ ok: true, value: '1250000.5' });
    expect(parseAmountInput('$12.99', usd)).toEqual({ ok: true, value: '12.99' });
  });
});

describe('options', () => {
  it('accepts negatives when allowed (opening balances)', () => {
    expect(parseAmountInput('-1.500.000', { ...idr, allowNegative: true })).toEqual({
      ok: true,
      value: '-1500000',
    });
    expect(parseAmountInput('−200', { ...idr, allowNegative: true })).toEqual({
      ok: true,
      value: '-200',
    });
  });

  it('rejects zero when a positive amount is required', () => {
    const result = parseAmountInput('0,00', { ...idr, allowZero: false });
    expect(result.ok).toBe(false);
  });

  it('respects currencies without decimals', () => {
    const result = parseAmountInput('500.5', { locale: 'en-US', currency: 'JPY' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/don’t have decimals/);
  });
});

describe('formatAmountForInput', () => {
  it('round-trips with the parser', () => {
    for (const value of ['1250000', '1250000.5', '-200', '0']) {
      const shown = formatAmountForInput(value, 'en-ID');
      expect(parseAmountInput(shown, { ...idr, allowNegative: true })).toEqual({ ok: true, value });
    }
    expect(formatAmountForInput('1250000.5', 'en-ID')).toBe('1.250.000,5');
    // Amounts from the API carry four decimals.
    expect(formatAmountForInput('250000.0000', 'en-ID')).toBe('250.000');
    expect(formatAmountForInput('-12.5000', 'en-US')).toBe('-12.5');
    expect(formatAmountForInput('1250000.5', 'en-US')).toBe('1,250,000.5');
  });
});
