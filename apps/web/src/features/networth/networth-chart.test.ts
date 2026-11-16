import { describe, expect, it } from 'vitest';
import { niceTicks } from './networth-chart';

describe('net worth chart ticks', () => {
  it('rounds to clean steps that cover the data', () => {
    expect(niceTicks(10_000_000, 212_000_000)).toEqual([0, 50e6, 100e6, 150e6, 200e6, 250e6]);
    expect(niceTicks(1_514_000_000, 1_521_000_000)).toEqual([
      1_514_000_000, 1_516_000_000, 1_518_000_000, 1_520_000_000, 1_522_000_000,
    ]);
  });

  it('crosses zero on a tick when net worth goes negative', () => {
    const ticks = niceTicks(-4_000_000, 6_000_000);
    expect(ticks).toContain(0);
    expect(ticks[0]).toBeLessThanOrEqual(-4_000_000);
    expect(ticks.at(-1)).toBeGreaterThanOrEqual(6_000_000);
  });

  it('pads a flat line so it sits inside the axis', () => {
    const ticks = niceTicks(1_000_000, 1_000_000);
    expect(ticks[0]).toBeLessThan(1_000_000);
    expect(ticks.at(-1)).toBeGreaterThan(1_000_000);
    expect(niceTicks(0, 0)).toEqual([-1, -0.5, 0, 0.5, 1]);
  });
});
