import { CURRENCIES, type CurrencyCode } from '@monvora/shared';

export type AmountParse = { ok: true; value: string } | { ok: false; error: string };

export function numberSeparators(locale: string): { group: string; decimal: string } {
  const parts = new Intl.NumberFormat(locale).formatToParts(12345.6);
  return {
    group: parts.find((p) => p.type === 'group')?.value ?? ',',
    decimal: parts.find((p) => p.type === 'decimal')?.value ?? '.',
  };
}

/**
 * Reads an amount the way people type it in their number format
 * ("1.250.000" or "1.250.000,50" in en-ID; "1,250,000.50" in en-US) and
 * returns a canonical decimal string ("1250000.50"). Ambiguous input such as
 * "1.5" in en-ID is rejected with a hint instead of being guessed.
 */
export function parseAmountInput(
  raw: string,
  {
    locale,
    currency,
    allowNegative = false,
    allowZero = true,
  }: { locale: string; currency: CurrencyCode; allowNegative?: boolean; allowZero?: boolean },
): AmountParse {
  const { group, decimal } = numberSeparators(locale);
  // `\s` also matches the no-break spaces (U+00A0, U+202F) Intl puts in formatted numbers.
  let text = raw.trim().replace(/\s/g, '');
  if (!text) return { ok: false, error: 'Enter an amount.' };

  let negative = false;
  if (/^[-−]/.test(text)) {
    negative = true;
    text = text.slice(1);
  }
  // Tolerate a leading currency code or symbol ("Rp", "IDR", "$").
  text = text.replace(/^[A-Za-z$€£¥₹₩฿₱]+/, '');
  if (negative && !allowNegative) return { ok: false, error: 'Use a positive amount.' };

  const [integerPart, ...rest] = text.split(decimal);
  if (rest.length > 1 || integerPart === undefined) {
    return { ok: false, error: separatorHint(group, decimal) };
  }
  const fraction = rest[0] ?? '';

  const groups = integerPart.split(group);
  const groupsValid =
    groups.length === 1 || groups.slice(1).every((g) => g.length === 3 && /^\d+$/.test(g));
  if (!groupsValid || (groups.length > 1 && !/^\d{1,3}$/.test(groups[0] ?? ''))) {
    return { ok: false, error: separatorHint(group, decimal) };
  }
  const digits = groups.join('');
  if (!/^\d+$/.test(digits) || (rest.length === 1 && !/^\d+$/.test(fraction))) {
    return { ok: false, error: 'Use digits only.' };
  }
  if (digits.replace(/^0+(?=\d)/, '').length > 15) {
    return { ok: false, error: 'That amount is too large.' };
  }

  const minor = CURRENCIES[currency].minorUnits;
  const significant = fraction.replace(/0+$/, '');
  if (significant.length > minor) {
    return {
      ok: false,
      error:
        minor === 0
          ? `${currency} amounts don’t have decimals.`
          : `${currency} amounts can have at most ${minor} decimals.`,
    };
  }

  const integer = digits.replace(/^0+(?=\d)/, '');
  const value = significant ? `${integer}.${significant}` : integer;
  if (!allowZero && /^0(\.0+)?$/.test(value)) {
    return { ok: false, error: 'Amount must be greater than zero.' };
  }
  return { ok: true, value: negative && value !== '0' ? `-${value}` : value };
}

function separatorHint(group: string, decimal: string): string {
  const sample = `1${group}250${group}000${decimal}50`;
  return `Check the separators, e.g. ${sample} (“${group}” for thousands, “${decimal}” for decimals).`;
}

/** Shows a decimal string in the user's number format for editing ("1250000.5" → "1.250.000,5"). */
export function formatAmountForInput(value: string, locale: string): string {
  if (!value) return '';
  const { group, decimal } = numberSeparators(locale);
  const negative = value.startsWith('-');
  const [int = '0', rawFrac = ''] = value.replace('-', '').split('.');
  // Stored amounts carry 4 decimals ("250000.0000"); show only significant ones.
  const frac = rawFrac.replace(/0+$/, '');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, group);
  return `${negative ? '-' : ''}${grouped}${frac ? decimal + frac : ''}`;
}
