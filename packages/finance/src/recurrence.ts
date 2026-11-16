import {
  addDays,
  addMonths,
  daysBetween,
  type IsoDate,
  type RecurrenceFrequency,
} from '@monvora/shared';

export interface RecurrenceRule {
  frequency: RecurrenceFrequency;
  /** Every `interval` days/weeks/months/years. */
  interval: number;
  startDate: IsoDate;
  endDate: IsoDate | null;
}

/**
 * The n-th date of a schedule (0 is the start). Always computed from the start,
 * never from the previous date, so a rule that starts on the 31st falls on the
 * last day of shorter months and returns to the 31st afterwards (no drift).
 */
export function occurrenceAt(rule: RecurrenceRule, n: number): IsoDate {
  const step = n * rule.interval;
  switch (rule.frequency) {
    case 'daily':
      return addDays(rule.startDate, step);
    case 'weekly':
      return addDays(rule.startDate, 7 * step);
    case 'monthly':
      return addMonths(rule.startDate, step);
    case 'yearly':
      return addMonths(rule.startDate, 12 * step);
  }
}

function monthsBetween(from: IsoDate, to: IsoDate) {
  return (
    (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
    (Number(to.slice(5, 7)) - Number(from.slice(5, 7)))
  );
}

/** A safe index to start searching from: at or before the first date on or after `date`. */
function indexNear(rule: RecurrenceRule, date: IsoDate): number {
  if (date <= rule.startDate) return 0;
  const span =
    rule.frequency === 'daily'
      ? daysBetween(rule.startDate, date)
      : rule.frequency === 'weekly'
        ? Math.floor(daysBetween(rule.startDate, date) / 7)
        : rule.frequency === 'monthly'
          ? monthsBetween(rule.startDate, date)
          : Math.floor(monthsBetween(rule.startDate, date) / 12);
  return Math.max(0, Math.floor(span / rule.interval) - 1);
}

/** Every date of the schedule from `from` to `to` (both included), within its end, at most `limit`. */
export function occurrencesBetween(
  rule: RecurrenceRule,
  from: IsoDate,
  to: IsoDate,
  limit = 400,
): IsoDate[] {
  const last = rule.endDate && rule.endDate < to ? rule.endDate : to;
  const dates: IsoDate[] = [];
  for (let n = indexNear(rule, from); dates.length < limit; n += 1) {
    const date = occurrenceAt(rule, n);
    if (date > last) break;
    if (date >= from) dates.push(date);
  }
  return dates;
}

/** The first date on or after `date`, or null once the schedule has ended. */
export function firstOnOrAfter(rule: RecurrenceRule, date: IsoDate): IsoDate | null {
  for (let n = indexNear(rule, date); ; n += 1) {
    const next = occurrenceAt(rule, n);
    if (rule.endDate && next > rule.endDate) return null;
    if (next >= date) return next;
  }
}
