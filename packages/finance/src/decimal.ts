import { Decimal as DecimalJs } from 'decimal.js';

/**
 * Monvora's decimal constructor. A clone, so the library's global
 * configuration is never mutated by (or for) other code.
 * Rounding is half-up, the convention people expect on statements.
 */
export const Dec = DecimalJs.clone({
  precision: 40,
  rounding: DecimalJs.ROUND_HALF_UP,
  toExpNeg: -40,
  toExpPos: 40,
});

export type Decimal = InstanceType<typeof Dec>;

/** Storage scale of every money column: NUMERIC(19,4). */
export const STORAGE_SCALE = 4;

export function dec(value: string | Decimal): Decimal {
  return new Dec(value);
}

/** Fixed-scale string, e.g. `toScale(dec('1.5'), 4) === '1.5000'`. */
export function toScale(value: string | Decimal, scale: number = STORAGE_SCALE): string {
  return dec(value).toFixed(scale);
}

export function sum(values: readonly (string | Decimal)[]): Decimal {
  return values.reduce<Decimal>((acc, v) => acc.plus(v), new Dec(0));
}
