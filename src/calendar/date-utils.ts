/**
 * Calendar arithmetic, all in local time.
 *
 * The navigation bug this replaces: `date.setMonth(date.getMonth() - 1)` on a
 * day-of-month that the neighbouring month does not have. From 31 January,
 * "next month" landed on 3 March — February was skipped entirely. Every
 * function here normalises to the first of the month first.
 */
import { formatIsoDate, parseIsoDate } from '../syntax';

export const WEEK_LENGTH = 7;
/** Six rows of seven days: the largest a month grid ever needs. */
export const MONTH_GRID_LENGTH = 6 * WEEK_LENGTH;

export interface GridDay {
  date: Date;
  iso: string;
  inMonth: boolean;
  isToday: boolean;
  isWeekend: boolean;
}

/** Midnight of the same day, so comparisons ignore the clock. */
export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** Moves by whole months, anchored to the first — never overflows. */
export function shiftMonth(date: Date, months: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

/** Moves by whole years, anchored to 1 January. */
export function shiftYear(date: Date, years: number): Date {
  return new Date(date.getFullYear() + years, 0, 1);
}

/** Monday of the week `date` falls in. */
export function startOfWeek(date: Date): Date {
  const day = date.getDay();
  const offset = day === 0 ? -6 : 1 - day;
  return addDays(startOfDay(date), offset);
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function isWeekend(date: Date): boolean {
  const day = date.getDay();
  return day === 0 || day === 6;
}

function toGridDay(date: Date, inMonth: boolean, today: Date): GridDay {
  return {
    date,
    iso: formatIsoDate(date),
    inMonth,
    isToday: isSameDay(date, today),
    isWeekend: isWeekend(date),
  };
}

/** The seven days of the week `date` falls in, Monday first. */
export function weekDays(date: Date, today = new Date()): GridDay[] {
  const monday = startOfWeek(date);
  return Array.from({ length: WEEK_LENGTH }, (_, index) =>
    toGridDay(addDays(monday, index), true, today)
  );
}

/**
 * A six-by-seven grid covering `date`'s month, padded with the neighbouring
 * months so every row is full.
 */
export function monthGrid(date: Date, today = new Date()): GridDay[] {
  const firstOfMonth = new Date(date.getFullYear(), date.getMonth(), 1);
  const start = startOfWeek(firstOfMonth);
  const month = date.getMonth();

  return Array.from({ length: MONTH_GRID_LENGTH }, (_, index) => {
    const day = addDays(start, index);
    return toGridDay(day, day.getMonth() === month, today);
  });
}

/** The twelve months of `date`'s year as first-of-month dates. */
export function monthsOfYear(date: Date): Date[] {
  return Array.from({ length: 12 }, (_, index) => new Date(date.getFullYear(), index, 1));
}

/**
 * `true` if the ISO day falls inside the month of `date`.
 *
 * Compares strings rather than `Date` objects on purpose: `new Date('2025-06-01')`
 * is parsed as UTC midnight and reports May in any western time zone, which is
 * how the year view used to file tasks under the wrong month.
 */
export function isInMonth(iso: string, date: Date): boolean {
  const prefix = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  return iso.startsWith(prefix);
}

/** Inclusive list of ISO days from `from` to `to`, capped at `limit` days. */
export function isoRange(from: string, to: string, limit = 400): string[] {
  const start = parseIsoDate(from);
  const end = parseIsoDate(to);
  if (!start || !end || end < start) return from === to || !end ? [from] : [];

  const days: string[] = [];
  for (let cursor = start; cursor <= end && days.length < limit; cursor = addDays(cursor, 1)) {
    days.push(formatIsoDate(cursor));
  }
  return days;
}
