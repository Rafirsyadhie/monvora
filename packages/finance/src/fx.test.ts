import { describe, expect, it } from 'vitest';
import { convertAmount, crossRate } from './fx.js';

// ECB reference rates of 13 Nov 2026 (1 EUR = …).
const ecb = { IDR: '20163.71', USD: '1.1052', GBP: '0.83559', JPY: '176.83' };

// Expected values checked independently with BigInt division (round half up).
describe('crossRate', () => {
  it('derives cross rates through the euro, to 10 decimals', () => {
    expect(crossRate(ecb, 'USD', 'IDR')).toBe('18244.3992037640');
    expect(crossRate(ecb, 'IDR', 'USD')).toBe('0.0000548113');
    expect(crossRate(ecb, 'GBP', 'JPY')).toBe('211.6229251188');
  });

  it('handles the euro itself and same-currency pairs', () => {
    expect(crossRate(ecb, 'EUR', 'IDR')).toBe('20163.7100000000');
    expect(crossRate(ecb, 'IDR', 'EUR')).toBe('0.0000495940');
    expect(crossRate(ecb, 'IDR', 'IDR')).toBe('1.0000000000');
  });

  it('returns null instead of guessing when a rate is missing', () => {
    expect(crossRate(ecb, 'SGD', 'IDR')).toBeNull();
    expect(crossRate({}, 'USD', 'EUR')).toBeNull();
  });
});

describe('convertAmount', () => {
  it('converts at the stored rate, to 4 decimals', () => {
    expect(convertAmount('100', '18244.3992037640')).toBe('1824439.9204');
    expect(convertAmount('12.5', '18244.3992037640')).toBe('228054.9900');
    expect(convertAmount('1500000', '0.0000548113')).toBe('82.2170');
  });

  it('is exact for identity conversions', () => {
    expect(convertAmount('125000.5', '1.0000000000')).toBe('125000.5000');
  });
});
