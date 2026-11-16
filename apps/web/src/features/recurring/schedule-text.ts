import { describeSchedule, type RecurrenceFrequency } from '@monvora/shared';

/** 1st, 2nd, 3rd, 4th … 11th, 12th, 13th … 21st, 31st. */
const ordinal = (n: number) => {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  const suffix: Record<number, string> = { 1: 'st', 2: 'nd', 3: 'rd' };
  return `${n}${suffix[n % 10] ?? 'th'}`;
};

const utc = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** "Every month on the 25th", "Every 2 weeks on Monday", "Every year on 25 March". */
export function scheduleText(
  rule: { frequency: RecurrenceFrequency; interval: number; startDate: string },
  dateLocale: string,
): string {
  const base = describeSchedule(rule.frequency, rule.interval);
  const day = Number(rule.startDate.slice(8, 10));
  switch (rule.frequency) {
    case 'daily':
      return base;
    case 'weekly':
      return `${base} on ${new Intl.DateTimeFormat(dateLocale, { weekday: 'long', timeZone: 'UTC' }).format(utc(rule.startDate))}`;
    case 'monthly':
      return day >= 29
        ? `${base} on the ${ordinal(day)} (or the month’s last day)`
        : `${base} on the ${ordinal(day)}`;
    case 'yearly':
      return `${base} on ${new Intl.DateTimeFormat(dateLocale, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(utc(rule.startDate))}`;
  }
}
