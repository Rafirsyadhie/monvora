import { describe, expect, it } from 'vitest';
import { nextDueDate, payoffEstimate } from './debt.js';

describe('nextDueDate', () => {
  it('uses this month while the day is ahead, otherwise next month', () => {
    expect(nextDueDate(25, '2026-11-16')).toBe('2026-11-25');
    expect(nextDueDate(16, '2026-11-16')).toBe('2026-11-16');
    expect(nextDueDate(5, '2026-11-16')).toBe('2026-12-05');
    expect(nextDueDate(5, '2026-12-16')).toBe('2027-01-05');
  });

  it('falls on the last day of shorter months', () => {
    expect(nextDueDate(31, '2026-04-10')).toBe('2026-04-30');
    expect(nextDueDate(30, '2027-02-01')).toBe('2027-02-28');
    expect(nextDueDate(31, '2026-04-30')).toBe('2026-04-30');
    expect(nextDueDate(31, '2026-05-01')).toBe('2026-05-31');
  });
});

describe('payoffEstimate', () => {
  it('without interest, is just the balance divided by the payment', () => {
    expect(payoffEstimate({ balance: '1000000', annualRate: '0', payment: '300000' })).toEqual({
      months: 4,
      totalInterest: '0.0000',
      totalPaid: '1000000.0000',
      finalPayment: '100000.0000',
    });
  });

  it('adds monthly interest before each payment', () => {
    // 12% a year = 1% a month on Rp 1.000.000, paying Rp 500.000:
    // m1: +10.000 → 1.010.000 − 500.000 = 510.000
    // m2: +5.100 → 515.100 − 500.000 = 15.100
    // m3: +151 → 15.251 paid in full.
    expect(payoffEstimate({ balance: '1000000', annualRate: '12', payment: '500000' })).toEqual({
      months: 3,
      totalInterest: '15251.0000',
      totalPaid: '1015251.0000',
      finalPayment: '15251.0000',
    });
  });

  it('says when a payment never repays the debt', () => {
    expect(payoffEstimate({ balance: '10000000', annualRate: '24', payment: '200000' })).toEqual({
      months: null,
      reason: 'payment_too_low',
      firstMonthInterest: '200000.0000',
    });
    expect(
      payoffEstimate({ balance: '100000000', annualRate: '23.9', payment: '1991670' }),
    ).toMatchObject({
      months: null,
      reason: 'too_long',
    });
  });

  it('handles a debt that is already repaid', () => {
    expect(payoffEstimate({ balance: '0', annualRate: '20', payment: '100' })).toMatchObject({
      months: 0,
    });
  });
});
