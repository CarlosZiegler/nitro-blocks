import { definePrimitive, type ActionSource, type ActionStatus } from "../../core";

declare const civilDateBrand: unique symbol;

/** A Gregorian calendar day encoded as YYYY-MM-DD. */
export type CivilDate = string & { readonly [civilDateBrand]: true };
export type DateBounds = { minimum?: CivilDate; maximum?: CivilDate };
export type DatePickerState = {
  open: boolean;
  disabled: boolean;
  value: CivilDate | null;
  draft: CivilDate | null;
};
export type DatePickerActions = {
  open(source?: ActionSource): ActionStatus;
  setDate(date: CivilDate, source?: ActionSource): ActionStatus;
  confirm(source?: ActionSource): Promise<ActionStatus>;
  cancel(source?: ActionSource): ActionStatus;
};

export const datePickerPrimitive = definePrimitive<DatePickerState, DatePickerActions>()({
  parts: ["root", "label", "trigger", "value", "picker", "confirm", "cancel"],
});

export function isCivilDate(input: unknown): input is CivilDate {
  if (typeof input !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input)) return false;
  const [year, month, day] = input.split("-").map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= days[month - 1];
}

export function civilDate(input: string): CivilDate {
  if (!isCivilDate(input)) throw new RangeError("Expected a Gregorian date in YYYY-MM-DD format.");
  return input;
}

export function localCivilDate(date: Date): CivilDate {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return civilDate(`${year}-${month}-${day}`);
}

export function dateInBounds(date: CivilDate, { minimum, maximum }: DateBounds): boolean {
  return (!minimum || date >= minimum) && (!maximum || date <= maximum);
}

export function clampCivilDate(date: CivilDate, { minimum, maximum }: DateBounds) {
  if (minimum && maximum && minimum > maximum) {
    throw new RangeError("Date Picker minimum must be on or before its maximum.");
  }
  if (minimum && date < minimum) return minimum;
  if (maximum && date > maximum) return maximum;
  return date;
}

export function formatCivilDate(date: CivilDate, locale?: string) {
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
    calendar: "gregory",
  }).format(new Date(`${date}T00:00:00.000Z`));
}
