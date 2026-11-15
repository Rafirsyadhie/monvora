import {
  CURRENCIES,
  CURRENCY_CODES,
  DEFAULT_TIMEZONE,
  isValidTimeZone,
  NUMBER_LOCALES,
} from '@monvora/shared';
import { formatMoney } from '@/lib/money';

export const currencyOptions = CURRENCY_CODES.map((code) => ({
  id: code,
  label: `${code} — ${CURRENCIES[code].name}`,
}));

export const numberFormatOptions = NUMBER_LOCALES.map((locale) => ({
  id: locale,
  title: locale === 'en-ID' ? 'Dot for thousands' : 'Comma for thousands',
  detail: formatMoney('1250000.5', 'USD', { locale }).text.replace(/^\D+/, ''),
}));

export const weekStartOptions = [
  { id: '1', label: 'Monday' },
  { id: '0', label: 'Sunday' },
];

let zones: { id: string; label: string }[] | undefined;
export function timeZoneOptions() {
  zones ??= Intl.supportedValuesOf('timeZone').map((tz) => ({
    id: tz,
    label: tz.replace(/_/g, ' '),
  }));
  return zones;
}

/** The browser's time zone, if Monvora supports it; otherwise Jakarta. */
export function browserTimeZone(): string {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return tz && isValidTimeZone(tz) ? tz : DEFAULT_TIMEZONE;
}
