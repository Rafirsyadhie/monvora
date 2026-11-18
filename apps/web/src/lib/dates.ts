/** Locale for dates: Indonesian-style number users get day/month order in English. */
export function dateLocaleFor(numberLocale: string): string {
  return numberLocale === 'en-US' ? 'en-US' : 'en-GB';
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(locale: string, options: Intl.DateTimeFormatOptions) {
  const key = `${locale}|${JSON.stringify(options)}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' });
    formatters.set(key, f);
  }
  return f;
}

/** Formats a 'YYYY-MM-DD' calendar date without shifting it through time zones. */
export function formatDate(
  isoDate: string,
  locale: string,
  style: 'day' | 'dayYear' | 'short' | 'long' | 'month' = 'short',
): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  const options: Record<typeof style, Intl.DateTimeFormatOptions> = {
    day: { weekday: 'short', day: 'numeric', month: 'short' },
    dayYear: { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' },
    short: { day: 'numeric', month: 'short', year: 'numeric' },
    long: { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
    month: { month: 'long', year: 'numeric' },
  };
  return formatter(locale, options[style]).format(date);
}

/** "1–30 Nov 2026" style range label. */
export function formatRange(from: string, to: string, locale: string): string {
  const a = new Date(`${from}T00:00:00Z`);
  const b = new Date(`${to}T00:00:00Z`);
  return formatter(locale, { day: 'numeric', month: 'short', year: 'numeric' }).formatRange(a, b);
}

/** A short range, the year only when it isn't this one: "1–18 Oct", "1 Dec 2025 – 3 Jan 2026". */
export function formatShortRange(from: string, to: string, locale: string, today: string): string {
  const a = new Date(`${from}T00:00:00Z`);
  const b = new Date(`${to}T00:00:00Z`);
  const thisYear = from.slice(0, 4) === today.slice(0, 4) && to.slice(0, 4) === today.slice(0, 4);
  const options: Intl.DateTimeFormatOptions = thisYear
    ? { day: 'numeric', month: 'short' }
    : { day: 'numeric', month: 'short', year: 'numeric' };
  return from === to
    ? formatter(locale, options).format(a)
    : formatter(locale, options).formatRange(a, b);
}

/** A 'YYYY-MM' month: "Nov", "Nov 2026" or "November 2026". */
export function formatMonth(
  month: string,
  locale: string,
  style: 'short' | 'shortYear' | 'long' = 'long',
): string {
  const date = new Date(`${month}-01T00:00:00Z`);
  const options: Record<typeof style, Intl.DateTimeFormatOptions> = {
    short: { month: 'short' },
    shortYear: { month: 'short', year: 'numeric' },
    long: { month: 'long', year: 'numeric' },
  };
  return formatter(locale, options[style]).format(date);
}
