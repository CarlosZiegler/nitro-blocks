import { civilDate, isCivilDate, type CivilDate } from "../date-picker/primitive";

/**
 * Calendar arithmetic on `CivilDate` strings. Days are counted from 1970-01-01 with integer math
 * (proleptic Gregorian), so nothing depends on `Date`, the device time zone or the JS engine.
 */

declare const civilMonthBrand: unique symbol;

/** A Gregorian month encoded as YYYY-MM. */
export type CivilMonth = string & { readonly [civilMonthBrand]: true };

/** 0 is Sunday, 6 is Saturday. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export function isCivilMonth(input: unknown): input is CivilMonth {
  if (typeof input !== "string" || !/^\d{4}-\d{2}$/.test(input)) return false;
  const year = Number(input.slice(0, 4));
  const month = Number(input.slice(5, 7));
  return year >= 1 && month >= 1 && month <= 12;
}

export function civilMonth(input: string): CivilMonth {
  if (!isCivilMonth(input)) throw new RangeError("Expected a Gregorian month in YYYY-MM format.");
  return input;
}

const pad = (value: number, width: number) => String(value).padStart(width, "0");

export function parts(date: CivilDate): { year: number; month: number; day: number } {
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)), day: Number(date.slice(8, 10)) };
}

export function isLeapYear(year: number) {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function daysInMonth(year: number, month: number) {
  return [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]!;
}

/** Days since 1970-01-01 (Howard Hinnant's days_from_civil). */
export function toDayNumber(date: CivilDate): number {
  const { year, month, day } = parts(date);
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const mp = (month + 9) % 12;
  const doy = Math.floor((153 * mp + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146_097 + doe - 719_468;
}

const firstDay = -719_162; // 0001-01-01
const lastDay = 2_932_896; // 9999-12-31

/** The civil day for a day number, clamped to years 1 through 9999. */
export function fromDayNumber(input: number): CivilDate {
  const days = Math.min(Math.max(Math.trunc(input), firstDay), lastDay) + 719_468;
  const era = Math.floor(days / 146_097);
  const doe = days - era * 146_097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36_524) - Math.floor(doe / 146_096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  const year = yoe + era * 400 + (month <= 2 ? 1 : 0);
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}` as CivilDate;
}

export function addDays(date: CivilDate, days: number): CivilDate {
  return fromDayNumber(toDayNumber(date) + days);
}

/** `to - from` in days. */
export function daysBetween(from: CivilDate, to: CivilDate) {
  return toDayNumber(to) - toDayNumber(from);
}

export function weekdayOf(date: CivilDate): Weekday {
  // 1970-01-01 was a Thursday.
  return ((((toDayNumber(date) + 4) % 7) + 7) % 7) as Weekday;
}

export function monthOf(date: CivilDate): CivilMonth {
  return date.slice(0, 7) as CivilMonth;
}

export function firstOfMonth(month: CivilMonth): CivilDate {
  return `${month}-01` as CivilDate;
}

export function lastOfMonth(month: CivilMonth): CivilDate {
  const year = Number(month.slice(0, 4));
  const value = Number(month.slice(5, 7));
  return `${month}-${pad(daysInMonth(year, value), 2)}` as CivilDate;
}

export function addMonths(month: CivilMonth, count: number): CivilMonth {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + Math.trunc(count);
  const year = Math.min(Math.max(Math.floor(index / 12), 1), 9999);
  return `${pad(year, 4)}-${pad((index % 12 + 12) % 12 + 1, 2)}` as CivilMonth;
}

/** `to - from` in months. */
export function monthsBetween(from: CivilMonth, to: CivilMonth) {
  const index = (month: CivilMonth) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7));
  return index(to) - index(from);
}

/** The same day in another month, clamped to that month's length (Jan 31 + 1 month → Feb 28). */
export function addMonthsToDate(date: CivilDate, count: number): CivilDate {
  const month = addMonths(monthOf(date), count);
  const { day } = parts(date);
  const year = Number(month.slice(0, 4));
  return `${month}-${pad(Math.min(day, daysInMonth(year, Number(month.slice(5, 7)))), 2)}` as CivilDate;
}

/** The first day of the week that contains `date`. */
export function startOfWeek(date: CivilDate, firstWeekday: Weekday): CivilDate {
  return addDays(date, -((weekdayOf(date) - firstWeekday + 7) % 7));
}

/**
 * The weeks of a month, each seven days long and starting on `firstWeekday`. Days of the
 * neighbouring months are `null`, so a grid can leave them blank.
 */
export function monthGrid(month: CivilMonth, firstWeekday: Weekday): (CivilDate | null)[][] {
  const first = firstOfMonth(month);
  const last = lastOfMonth(month);
  const weeks: (CivilDate | null)[][] = [];
  let cursor = startOfWeek(first, firstWeekday);
  while (cursor <= last) {
    const week: (CivilDate | null)[] = [];
    for (let index = 0; index < 7; index += 1) {
      week.push(monthOf(cursor) === month ? cursor : null);
      cursor = addDays(cursor, 1);
    }
    weeks.push(week);
  }
  return weeks;
}

/** The seven days of the week that contains `date`. */
export function weekDays(date: CivilDate, firstWeekday: Weekday): CivilDate[] {
  const start = startOfWeek(date, firstWeekday);
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

export function minDate(a: CivilDate, b: CivilDate) {
  return a <= b ? a : b;
}

export function maxDate(a: CivilDate, b: CivilDate) {
  return a >= b ? a : b;
}

export { civilDate, isCivilDate, type CivilDate };
