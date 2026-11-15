import { describe, expect, it } from 'vitest';
import { decimalString, fitsCurrencyPrecision, positiveAmount, signedAmount } from './money.js';

describe('decimalString', () => {
  it.each(['0', '1', '1250000', '0.5', '1250000.25', '999999999999999.9999', '-42.10'])(
    'accepts %s',
    (v) => {
      expect(decimalString.safeParse(v).success).toBe(true);
    },
  );

  it.each([
    '',
    '01',
    '1.',
    '.5',
    '1.23456',
    '1e5',
    '1,000',
    '1000000000000000',
    'NaN',
    '-0',
    '-0.00',
  ])('rejects %s', (v) => {
    expect(decimalString.safeParse(v).success).toBe(false);
  });

  it('trims surrounding whitespace', () => {
    expect(decimalString.parse(' 12.5 ')).toBe('12.5');
  });
});

describe('positiveAmount', () => {
  it('rejects zero and negatives', () => {
    expect(positiveAmount.safeParse('0').success).toBe(false);
    expect(positiveAmount.safeParse('0.0000').success).toBe(false);
    expect(positiveAmount.safeParse('-5').success).toBe(false);
  });

  it('accepts the smallest representable amount', () => {
    expect(positiveAmount.safeParse('0.0001').success).toBe(true);
  });
});

describe('signedAmount', () => {
  it('accepts negative balances (money owed)', () => {
    expect(signedAmount.safeParse('-2500000').success).toBe(true);
  });
});

describe('fitsCurrencyPrecision', () => {
  it('allows up to two decimals for IDR and USD', () => {
    expect(fitsCurrencyPrecision('1250000.50', 'IDR')).toBe(true);
    expect(fitsCurrencyPrecision('10.123', 'USD')).toBe(false);
  });

  it('rejects fractional yen but tolerates trailing zeros', () => {
    expect(fitsCurrencyPrecision('500.5', 'JPY')).toBe(false);
    expect(fitsCurrencyPrecision('500.00', 'JPY')).toBe(true);
  });
});
