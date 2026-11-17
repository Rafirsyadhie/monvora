/**
 * Supported currencies. Every code here is published in the European Central
 * Bank reference-rate set, so automatic conversion is possible for all of them.
 *
 * `minorUnits` is the ISO 4217 precision we accept on input.
 * `displayDecimals` is how many decimals the UI shows by default.
 */
export const CURRENCIES = {
  IDR: { name: 'Indonesian Rupiah', minorUnits: 2, displayDecimals: 0 },
  USD: { name: 'US Dollar', minorUnits: 2, displayDecimals: 2 },
  EUR: { name: 'Euro', minorUnits: 2, displayDecimals: 2 },
  SGD: { name: 'Singapore Dollar', minorUnits: 2, displayDecimals: 2 },
  MYR: { name: 'Malaysian Ringgit', minorUnits: 2, displayDecimals: 2 },
  THB: { name: 'Thai Baht', minorUnits: 2, displayDecimals: 2 },
  PHP: { name: 'Philippine Peso', minorUnits: 2, displayDecimals: 2 },
  JPY: { name: 'Japanese Yen', minorUnits: 0, displayDecimals: 0 },
  KRW: { name: 'South Korean Won', minorUnits: 0, displayDecimals: 0 },
  CNY: { name: 'Chinese Yuan', minorUnits: 2, displayDecimals: 2 },
  HKD: { name: 'Hong Kong Dollar', minorUnits: 2, displayDecimals: 2 },
  INR: { name: 'Indian Rupee', minorUnits: 2, displayDecimals: 2 },
  AUD: { name: 'Australian Dollar', minorUnits: 2, displayDecimals: 2 },
  NZD: { name: 'New Zealand Dollar', minorUnits: 2, displayDecimals: 2 },
  GBP: { name: 'British Pound', minorUnits: 2, displayDecimals: 2 },
  CHF: { name: 'Swiss Franc', minorUnits: 2, displayDecimals: 2 },
  CAD: { name: 'Canadian Dollar', minorUnits: 2, displayDecimals: 2 },
} as const satisfies Record<string, { name: string; minorUnits: number; displayDecimals: number }>;

export type CurrencyCode = keyof typeof CURRENCIES;

export const CURRENCY_CODES = Object.keys(CURRENCIES) as [CurrencyCode, ...CurrencyCode[]];

export const DEFAULT_CURRENCY: CurrencyCode = 'IDR';
export const DEFAULT_NUMBER_LOCALE = 'en-ID';
export const DEFAULT_TIMEZONE = 'Asia/Jakarta';

export function isCurrencyCode(value: string): value is CurrencyCode {
  return Object.hasOwn(CURRENCIES, value);
}

/** Where every non-identity rate comes from. Shown next to converted amounts. */
export const RATE_SOURCE_LABEL = 'ECB reference rate';
