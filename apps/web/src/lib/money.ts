import { CURRENCIES, DEFAULT_NUMBER_LOCALE, type CurrencyCode } from '@monvora/shared';

export interface MoneyFormatOptions {
  locale?: string;
  /** `always` shows + for positive values (cash flow); `auto` only shows −. */
  sign?: 'auto' | 'always' | 'never';
  /** Compact notation for axis labels and tight summaries (e.g. "Rp 1,3M"). */
  compact?: boolean;
}

export interface MoneyParts {
  /** '−' (true minus), '+', or ''. */
  sign: string;
  /** Everything except sign and fraction, e.g. "Rp 1.250.000". */
  body: string;
  /** Decimal separator + fraction digits, e.g. ",50"; empty when none shown. */
  fraction: string;
  /** Full accessible string, e.g. "−Rp 125.000". */
  text: string;
}

const formatters = new Map<string, Intl.NumberFormat>();

/** Narrow symbols shared by several supported currencies ($: USD, SGD, AUD…; ¥: JPY, CNY). */
const AMBIGUOUS_NARROW = new Set(['$', '¥']);

/**
 * "Rp", "€", "£" stay short; a symbol several currencies share gets the
 * locale's full form instead ("US$", "SGD", "A$", "JP¥"), so amounts in
 * different currencies can't be mistaken for each other.
 */
function currencyDisplay(locale: string, currency: CurrencyCode): 'narrowSymbol' | 'symbol' {
  const narrow = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
  })
    .formatToParts(0)
    .find((p) => p.type === 'currency')?.value;
  return narrow && AMBIGUOUS_NARROW.has(narrow) ? 'symbol' : 'narrowSymbol';
}

function formatter(locale: string, currency: CurrencyCode, compact: boolean, sign: string) {
  const key = `${locale}|${currency}|${compact}|${sign}`;
  let f = formatters.get(key);
  if (!f) {
    const decimals = CURRENCIES[currency].displayDecimals;
    f = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      currencyDisplay: currencyDisplay(locale, currency),
      signDisplay: sign === 'always' ? 'exceptZero' : sign === 'never' ? 'never' : 'negative',
      ...(compact
        ? { notation: 'compact', maximumFractionDigits: 1 }
        : { minimumFractionDigits: decimals, maximumFractionDigits: decimals }),
    });
    formatters.set(key, f);
  }
  return f;
}

/**
 * Formats a decimal string exactly. Intl accepts strings as exact decimals,
 * so amounts never pass through floating point.
 */
export function formatMoney(
  amount: string,
  currency: CurrencyCode,
  { locale = DEFAULT_NUMBER_LOCALE, sign = 'auto', compact = false }: MoneyFormatOptions = {},
): MoneyParts {
  // Intl's string overload is exact (ES2023); the cast satisfies older lib typings.
  const parts = formatter(locale, currency, compact, sign).formatToParts(
    amount as unknown as number,
  );
  let signText = '';
  let body = '';
  let fraction = '';
  let inFraction = false;
  for (const part of parts) {
    if (part.type === 'minusSign') signText = '−';
    else if (part.type === 'plusSign') signText = '+';
    // A compact amount ("Rp 1,2 M") keeps its decimals in place, before the suffix.
    else if (part.type === 'decimal' && !compact) {
      inFraction = true;
      fraction += part.value;
    } else if (part.type === 'fraction' && !compact) fraction += part.value;
    else if (inFraction && part.type === 'literal') fraction += part.value;
    else body += part.value;
  }
  body = body.trim();
  return { sign: signText, body, fraction, text: `${signText}${body}${fraction}` };
}

/** Sign of a decimal string without converting it to a number. */
export function signOf(amount: string): -1 | 0 | 1 {
  const trimmed = amount.trim();
  if (/^-?0*(\.0*)?$/.test(trimmed)) return 0;
  return trimmed.startsWith('-') ? -1 : 1;
}
