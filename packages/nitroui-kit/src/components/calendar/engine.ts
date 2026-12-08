import {
  addDays,
  addMonths,
  addMonthsToDate,
  daysBetween,
  firstOfMonth,
  lastOfMonth,
  monthOf,
  startOfWeek,
  weekdayOf,
  isCivilDate,
  type CivilDate,
  type CivilMonth,
  type Weekday,
} from "./civil";
import { fillPattern, formatField, formatShortDate, type CalendarLocale } from "./locale";

/**
 * The selection engine every calendar surface shares: the month list, the paged month, the week
 * strip and the date range picker. Pure functions, no React, no native code.
 */

export type CalendarMode = "single" | "multiple" | "range";

/** A stay or period. `end` is `null` while the second day is still being chosen. */
export type DateRange = { readonly start: CivilDate; readonly end: CivilDate | null };

export type CalendarValue<Mode extends CalendarMode = CalendarMode> = {
  single: CivilDate | null;
  multiple: readonly CivilDate[];
  range: DateRange | null;
}[Mode];

/** Why a day cannot be chosen. `unavailable` days are drawn struck through. */
export type DayStatus = "available" | "disabled" | "unavailable";

export interface DayRules {
  /** Inclusive bounds. Days outside are disabled. */
  minimum?: CivilDate;
  maximum?: CivilDate;
  /** Days drawn dimmed that cannot be chosen, such as past days. */
  disabledDates?: readonly CivilDate[];
  isDateDisabled?: (date: CivilDate) => boolean;
  /** Days drawn struck through that cannot be chosen, such as booked nights. */
  unavailableDates?: readonly CivilDate[];
  isDateUnavailable?: (date: CivilDate) => boolean;
  /** Weekdays that cannot be chosen, 0 being Sunday. */
  disabledWeekdays?: readonly Weekday[];
}

export interface RangeRules {
  /** The fewest nights (days between start and end). 0 allows a range of a single day. */
  minNights?: number;
  /** The most nights. */
  maxNights?: number;
}

export interface SelectionRules extends DayRules, RangeRules {
  /** Multiple mode: the most days that can be selected. */
  maxSelections?: number;
}

/** What a tap on a day did. */
export type SelectionEvent =
  | "selected"
  | "deselected"
  | "start"
  | "end"
  | "cleared"
  | "unchanged";

export type SelectionRefusal = "disabled" | "unavailable" | "min-nights" | "max-selections";

export type SelectionResult<Value> =
  | { status: "accepted"; value: Value; event: SelectionEvent }
  | { status: "refused"; value: Value; reason: SelectionRefusal };

/** The rules, with list lookups turned into sets once. */
export interface CompiledRules extends SelectionRules {
  status(date: CivilDate): DayStatus;
}

export function compileRules(rules: SelectionRules): CompiledRules {
  const disabled = new Set(rules.disabledDates ?? []);
  const unavailable = new Set(rules.unavailableDates ?? []);
  const weekdays = new Set(rules.disabledWeekdays ?? []);
  return {
    ...rules,
    status(date) {
      if (rules.minimum && date < rules.minimum) return "disabled";
      if (rules.maximum && date > rules.maximum) return "disabled";
      if (disabled.has(date) || weekdays.has(weekdayOf(date)) || rules.isDateDisabled?.(date)) return "disabled";
      if (unavailable.has(date) || rules.isDateUnavailable?.(date)) return "unavailable";
      return "available";
    },
  };
}

/** The first day after `start` (exclusive) that cannot be part of a range, within `limit` days. */
export function nextBlockedDay(start: CivilDate, rules: CompiledRules, limit = 1_000): CivilDate | null {
  const through = addDays(start, limit);
  if (!rules.isDateDisabled && !rules.isDateUnavailable && !rules.disabledWeekdays?.length) {
    let first = rules.maximum && rules.maximum < through ? addDays(rules.maximum, 1) : null;
    for (const dates of [rules.disabledDates, rules.unavailableDates]) {
      for (const date of dates ?? []) {
        if (date > start && date <= through && (first === null || date < first)) first = date;
      }
    }
    return first;
  }
  const days = daysBetween(start, through);
  for (let offset = 1; offset <= days; offset += 1) {
    const day = addDays(start, offset);
    if (rules.status(day) !== "available") return day;
  }
  return null;
}

/**
 * Inclusive end bounds for the date window the grid is drawing. Complete selections
 * validate through their proposed end, which may be outside the window.
 */
export function endBounds(start: CivilDate, rules: CompiledRules, through = addDays(start, 1_001)): { first: CivilDate; last: CivilDate | null } {
  const minNights = Math.max(0, rules.minNights ?? 1);
  const first = addDays(start, minNights);
  const byNights = rules.maxNights === undefined ? null : addDays(start, rules.maxNights);
  let last = rules.maximum ?? null;
  if (byNights && (last === null || byNights < last)) last = byNights;
  const blocked = nextBlockedDay(start, rules, daysBetween(start, last && last < through ? last : through));
  if (blocked) last = addDays(blocked, -1);
  return { first, last };
}

function isRangeEndAllowed(start: CivilDate, end: CivilDate, rules: CompiledRules): boolean {
  const nights = daysBetween(start, end);
  return nights >= Math.max(0, rules.minNights ?? 1)
    && (rules.maxNights === undefined || nights <= rules.maxNights)
    && (!rules.maximum || end <= rules.maximum)
    && nextBlockedDay(start, rules, nights) === null;
}

export function sameRange(a: DateRange | null | undefined, b: DateRange | null | undefined) {
  if (!a || !b) return !a && !b;
  return a.start === b.start && a.end === b.end;
}

export function sameDates(a: readonly CivilDate[], b: readonly CivilDate[]) {
  return a.length === b.length && a.every((date, index) => date === b[index]);
}

export function sameValue(mode: CalendarMode, a: unknown, b: unknown) {
  if (mode === "range") return sameRange(a as DateRange | null, b as DateRange | null);
  if (mode === "multiple") return sameDates((a ?? []) as CivilDate[], (b ?? []) as CivilDate[]);
  return a === b;
}

/** Applies a tap on `date` to the current value. */
export function selectDay<Mode extends CalendarMode>(
  mode: Mode,
  current: CalendarValue<Mode>,
  date: CivilDate,
  rules: CompiledRules,
): SelectionResult<CalendarValue<Mode>> {
  return select(mode, current, date, rules) as SelectionResult<CalendarValue<Mode>>;
}

function select(mode: CalendarMode, current: CalendarValue, date: CivilDate, rules: CompiledRules): SelectionResult<CalendarValue> {
  type Value = CalendarValue;
  const status = rules.status(date);
  if (status !== "available") return { status: "refused", value: current, reason: status };
  if (mode === "single") {
    if (current === date) return { status: "accepted", value: current, event: "unchanged" };
    return { status: "accepted", value: date as Value, event: "selected" };
  }
  if (mode === "multiple") {
    const dates = (current ?? []) as readonly CivilDate[];
    if (dates.includes(date)) {
      return { status: "accepted", value: dates.filter((item) => item !== date) as Value, event: "deselected" };
    }
    if (rules.maxSelections !== undefined && dates.length >= rules.maxSelections) {
      return { status: "refused", value: current, reason: "max-selections" };
    }
    return { status: "accepted", value: [...dates, date].sort() as Value, event: "selected" };
  }
  const range = current as DateRange | null;
  const start = { start: date, end: null } as Value;
  if (!range || range.end !== null || date < range.start) return { status: "accepted", value: start, event: "start" };
  if (date === range.start) {
    if ((rules.minNights ?? 1) === 0) return { status: "accepted", value: { start: date, end: date } as Value, event: "end" };
    return { status: "accepted", value: null as Value, event: "cleared" };
  }
  if (daysBetween(range.start, date) < (rules.minNights ?? 1)) return { status: "refused", value: current, reason: "min-nights" };
  // Past the longest stay or across a blocked day: the tap starts a new range there.
  if (rules.status(range.start) !== "available" || !isRangeEndAllowed(range.start, date, rules)) {
    return { status: "accepted", value: start, event: "start" };
  }
  return { status: "accepted", value: { start: range.start, end: date } as Value, event: "end" };
}

/** Checks a value set from code or by an agent against the rules. */
export function isValueAllowed(mode: CalendarMode, value: unknown, rules: CompiledRules): boolean {
  if (value === null) return mode !== "multiple";
  if (mode === "single") return isCivilDate(value) && rules.status(value) === "available";
  if (mode === "multiple") {
    if (!Array.isArray(value)) return false;
    if (rules.maxSelections !== undefined && value.length > rules.maxSelections) return false;
    return value.every((date) => isCivilDate(date) && rules.status(date) === "available")
      && new Set(value).size === value.length;
  }
  if (typeof value !== "object" || value === null) return false;
  const { start, end } = value as { start?: unknown; end?: unknown };
  if (!isCivilDate(start) || rules.status(start) !== "available") return false;
  if (end === null) return true;
  if (!isCivilDate(end) || end < start) return false;
  return isRangeEndAllowed(start, end, rules);
}

/** Normalizes a multiple-mode value: unique and sorted. */
export function normalizeDates(dates: readonly CivilDate[]): CivilDate[] {
  return [...new Set(dates)].sort();
}

/** Nights between start and end, or `null` while the end is open. */
export function nightsIn(range: DateRange | null | undefined): number | null {
  if (!range || range.end === null) return null;
  return daysBetween(range.start, range.end);
}

/** Every day of a complete range, start and end included. */
export function daysIn(range: DateRange): CivilDate[] {
  if (range.end === null) return [range.start];
  const count = daysBetween(range.start, range.end);
  return Array.from({ length: count + 1 }, (_, index) => addDays(range.start, index));
}

// Parsing for agents and controllers ------------------------------------------------------------

/** "2026-09-04/2026-09-06" (ISO 8601 interval), or "2026-09-04/" while the end is open. */
export function formatRangeValue(range: DateRange | null): string | null {
  if (!range) return null;
  return `${range.start}/${range.end ?? ""}`;
}

export function parseRangeValue(input: unknown): DateRange | null | undefined {
  if (input === null || input === "") return null;
  if (typeof input !== "string") return undefined;
  const [start, end, extra] = input.split("/");
  if (extra !== undefined || !isCivilDate(start)) return undefined;
  if (end === undefined || end === "") return { start, end: null };
  return isCivilDate(end) && end >= start ? { start, end } : undefined;
}

// Presets -------------------------------------------------------------------------------------

export interface PresetContext {
  today: CivilDate;
  firstWeekday: Weekday;
}

/** A quick pick, such as "Today" or "Last 7 days". The label comes localized from the app. */
export interface CalendarPreset {
  id: string;
  label: string;
  range: DateRange | ((context: PresetContext) => DateRange);
}

export function resolvePreset(preset: CalendarPreset, context: PresetContext): DateRange {
  return typeof preset.range === "function" ? preset.range(context) : preset.range;
}

/** Range builders for common presets. Each returns a function of today and the week start. */
export const presetRanges = {
  today: () => ({ today }: PresetContext): DateRange => ({ start: today, end: today }),
  tomorrow: () => ({ today }: PresetContext): DateRange => {
    const day = addDays(today, 1);
    return { start: day, end: day };
  },
  /** Today and the `count - 1` days before it. */
  lastDays: (count: number) => ({ today }: PresetContext): DateRange => ({
    start: addDays(today, -Math.max(1, count) + 1),
    end: today,
  }),
  /** Today and the `count - 1` days after it. */
  nextDays: (count: number) => ({ today }: PresetContext): DateRange => ({
    start: today,
    end: addDays(today, Math.max(1, count) - 1),
  }),
  /**
   * The coming weekend as nights: Friday to Sunday (two nights). On a Saturday it starts today;
   * on a Sunday it is the next weekend.
   */
  thisWeekend: () => ({ today }: PresetContext): DateRange => {
    const weekday = weekdayOf(today);
    const start = weekday === 6 ? today : addDays(today, (5 - weekday + 7) % 7);
    return { start, end: addDays(start, weekday === 6 ? 1 : 2) };
  },
  /** The week that contains today, from the locale's first weekday. */
  thisWeek: () => ({ today, firstWeekday }: PresetContext): DateRange => {
    const start = startOfWeek(today, firstWeekday);
    return { start, end: addDays(start, 6) };
  },
  thisMonth: () => ({ today }: PresetContext): DateRange => {
    const month = monthOf(today);
    return { start: firstOfMonth(month), end: lastOfMonth(month) };
  },
  lastMonth: () => ({ today }: PresetContext): DateRange => {
    const month = addMonths(monthOf(today), -1);
    return { start: firstOfMonth(month), end: lastOfMonth(month) };
  },
  nextMonth: () => ({ today }: PresetContext): DateRange => {
    const month = addMonths(monthOf(today), 1);
    return { start: firstOfMonth(month), end: lastOfMonth(month) };
  },
};

export function canExpandPreset(range: DateRange): boolean {
  const count = (nightsIn(range) ?? 0) + 1;
  return count >= 1 && count <= 400;
}

/** A preset's value in the calendar's mode, or undefined if the range is too large to expand. */
export function presetValue(mode: CalendarMode, range: DateRange): CalendarValue | undefined {
  if (mode === "range") return range;
  if (mode === "single") return range.start;
  return canExpandPreset(range) ? daysIn(range) : undefined;
}

// Flexibility ---------------------------------------------------------------------------------

/** One choice of how flexible the dates are, e.g. "Exact dates" (0) or "± 2 days" (2). */
export interface FlexibilityOption {
  id: string;
  label: string;
  /** Days earlier or later the dates may move. */
  days: number;
}

// Summary -------------------------------------------------------------------------------------

/**
 * "Sep 4 – 6" or "Sep 30 – Oct 2", through `Intl.DateTimeFormat#formatRange` when the engine has
 * it, else both short dates joined by an en dash.
 */
export function formatRangeSummary(range: DateRange, names: CalendarLocale): string {
  if (range.end === null) return formatShortDate(names, range.start);
  if (range.end === range.start) return formatShortDate(names, range.start);
  const viaIntl = formatRangeIntl(range.start, range.end, names.locale);
  if (viaIntl) return viaIntl;
  // Hermes has no formatRange: collapse a shared month by the locale's short pattern.
  if (range.start.slice(0, 7) === range.end.slice(0, 7)) {
    const startDay = String(Number(range.start.slice(8, 10)));
    const endDay = String(Number(range.end.slice(8, 10)));
    const pattern = names.shortDatePattern;
    if (pattern.indexOf("{month}") < pattern.indexOf("{day}")) {
      return `${formatShortDate(names, range.start)} – ${endDay}`;
    }
    const month = names.monthsShort[Number(range.start.slice(5, 7)) - 1]!;
    // A day suffix such as German "4." belongs to both days: "4.–6. Sep".
    const suffix = /^\{day\}([^\s{]*)/.exec(pattern.slice(pattern.indexOf("{day}")))?.[1] ?? "";
    return fillPattern(pattern, { day: `${startDay}${suffix}–${endDay}`, month });
  }
  return `${formatShortDate(names, range.start)} – ${formatShortDate(names, range.end)}`;
}

function formatRangeIntl(start: CivilDate, end: CivilDate, locale: string): string | undefined {
  try {
    if (typeof Intl === "undefined") return undefined;
    const format = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC", calendar: "gregory" }) as Intl.DateTimeFormat & {
      formatRange?: (start: Date, end: Date) => string;
    };
    if (typeof format.formatRange !== "function") return undefined;
    const at = (date: CivilDate) => {
      const instant = new Date(0);
      instant.setUTCFullYear(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
      instant.setUTCHours(12, 0, 0, 0);
      return instant;
    };
    const text = format.formatRange(at(start), at(end));
    // A usable range names both days.
    const startDay = String(Number(start.slice(8, 10)));
    const endDay = String(Number(end.slice(8, 10)));
    return typeof text === "string" && text.includes(startDay) && text.includes(endDay)
      ? text.replace(/ /g, " ")
      : undefined;
  } catch {
    return undefined;
  }
}

/** A long spoken date, e.g. "Friday, September 4". */
export function formatLongDate(date: CivilDate, locale: string): string | undefined {
  return formatField(locale, date, { weekday: "long", month: "long", day: "numeric" });
}

// Paging --------------------------------------------------------------------------------------

export type CalendarLayout = "months" | "paged" | "week";

/** Clamps a month to the months that contain the bounds. */
export function clampMonth(month: CivilMonth, rules: Pick<DayRules, "minimum" | "maximum">): CivilMonth {
  if (rules.minimum && month < monthOf(rules.minimum)) return monthOf(rules.minimum);
  if (rules.maximum && month > monthOf(rules.maximum)) return monthOf(rules.maximum);
  return month;
}

/** The day a layout pages from: the first of the month, or the first day of the week. */
export function pageStart(layout: CalendarLayout, date: CivilDate, firstWeekday: Weekday): CivilDate {
  if (layout === "week") return startOfWeek(date, firstWeekday);
  return firstOfMonth(monthOf(date));
}

/** The next or previous page: a month, or seven days in the week strip. */
export function stepPage(layout: CalendarLayout, anchor: CivilDate, delta: number, firstWeekday: Weekday): CivilDate {
  if (layout === "week") return addDays(startOfWeek(anchor, firstWeekday), delta * 7);
  return firstOfMonth(monthOf(addMonthsToDate(firstOfMonth(monthOf(anchor)), delta)));
}

/** Whether a page has any day inside the bounds. */
export function pageInBounds(layout: CalendarLayout, start: CivilDate, rules: Pick<DayRules, "minimum" | "maximum">) {
  const end = layout === "week" ? addDays(start, 6) : lastOfMonth(monthOf(start));
  return (!rules.minimum || end >= rules.minimum) && (!rules.maximum || start <= rules.maximum);
}

// Day content for the native grid ---------------------------------------------------------------

/** Tones for subtitles and dots. Colors come from the theme. */
export type DayTone = "default" | "muted" | "accent" | "success" | "warning" | "danger";

/** Per-day content drawn under the number, such as a price or event dots. */
export interface DayContent {
  /** A short line under the day number, such as a price. Keep it to about six characters. */
  subtitle?: string;
  subtitleTone?: DayTone;
  /** Up to three dots, such as events. */
  dots?: readonly DayTone[];
  /** Extra words VoiceOver and TalkBack read after the date, such as "lowest price". */
  accessibilityLabel?: string;
}

/** Marks for a window of days, flattened for the native host. */
export interface DayMarks {
  dates: CivilDate[];
  /** Bits: 1 disabled, 2 unavailable (struck through). */
  flags: number[];
  subtitles: string[];
  subtitleTones: DayTone[];
  /** For each day, how many dots, then the dots themselves in `dotTones`. */
  dotCounts: number[];
  dotTones: DayTone[];
  accessibility: string[];
}

export const MARK_DISABLED = 1;
export const MARK_UNAVAILABLE = 2;

/**
 * Builds marks for every day of `[from, to]` that has a status other than available or some
 * content. Bounds and disabled weekdays are applied natively and are not repeated here.
 */
export function buildDayMarks(
  from: CivilDate,
  to: CivilDate,
  rules: SelectionRules,
  content?: (date: CivilDate) => DayContent | undefined,
): DayMarks {
  const marks: DayMarks = { dates: [], flags: [], subtitles: [], subtitleTones: [], dotCounts: [], dotTones: [], accessibility: [] };
  const local = compileRules({ ...rules, minimum: undefined, maximum: undefined, disabledWeekdays: undefined });
  const count = Math.min(Math.max(daysBetween(from, to), -1), 3_000);
  for (let offset = 0; offset <= count; offset += 1) {
    const date = addDays(from, offset);
    if ((rules.minimum && date < rules.minimum) || (rules.maximum && date > rules.maximum)) continue;
    const status = local.status(date);
    const day = content?.(date);
    const flags = status === "disabled" ? MARK_DISABLED : status === "unavailable" ? MARK_UNAVAILABLE : 0;
    if (!flags && !day) continue;
    const dots = (day?.dots ?? []).slice(0, 3);
    marks.dates.push(date);
    marks.flags.push(flags);
    marks.subtitles.push(day?.subtitle ?? "");
    marks.subtitleTones.push(day?.subtitleTone ?? "muted");
    marks.dotCounts.push(dots.length);
    marks.dotTones.push(...dots);
    marks.accessibility.push(day?.accessibilityLabel ?? day?.subtitle ?? "");
  }
  return marks;
}
