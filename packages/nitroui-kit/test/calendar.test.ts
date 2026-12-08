import { expect, test } from "bun:test";
import {
  addDays,
  addMonths,
  civilDate,
  civilMonth,
  daysBetween,
  fromDayNumber,
  monthGrid,
  startOfWeek,
  toDayNumber,
  weekdayOf,
} from "../src/components/calendar/civil";
import {
  buildDayMarks,
  compileRules,
  endBounds,
  formatRangeSummary,
  formatRangeValue,
  isValueAllowed,
  nightsIn,
  pageInBounds,
  pageStart,
  parseRangeValue,
  presetRanges,
  presetValue,
  resolvePreset,
  selectDay,
  stepPage,
  type DateRange,
} from "../src/components/calendar/engine";
import {
  formatDayLabel,
  formatMonthTitle,
  formatShortDate,
  resolveCalendarLocale,
  weekStartFor,
} from "../src/components/calendar/locale";

const d = civilDate;

test("day numbers round-trip across leap years and the supported years", () => {
  expect(toDayNumber(d("1970-01-01"))).toBe(0);
  expect(fromDayNumber(toDayNumber(d("2024-02-29")))).toBe(d("2024-02-29"));
  expect(fromDayNumber(toDayNumber(d("0001-01-01")))).toBe(d("0001-01-01"));
  expect(fromDayNumber(toDayNumber(d("9999-12-31")))).toBe(d("9999-12-31"));
  for (let day = -719_162; day <= 2_932_896; day += 9_973) {
    expect(toDayNumber(fromDayNumber(day))).toBe(day);
  }
  expect(fromDayNumber(-800_000)).toBe(d("0001-01-01"));
  expect(addDays(d("2026-12-31"), 1)).toBe(d("2027-01-01"));
  expect(daysBetween(d("2026-09-04"), d("2026-09-06"))).toBe(2);
  expect(weekdayOf(d("2026-12-03"))).toBe(4);
  expect(addMonths(civilMonth("2026-12"), 1)).toBe(civilMonth("2027-01"));
  expect(addMonths(civilMonth("2026-01"), -1)).toBe(civilMonth("2025-12"));
});

test("month grids start on the requested weekday and leave other months blank", () => {
  const sunday = monthGrid(civilMonth("2026-08"), 0);
  expect(sunday).toHaveLength(6);
  expect(sunday[0]).toEqual([null, null, null, null, null, null, d("2026-08-01")]);
  expect(sunday[5]?.[1]).toBe(d("2026-08-31"));
  const monday = monthGrid(civilMonth("2026-08"), 1);
  expect(monday[0]?.[5]).toBe(d("2026-08-01"));
  expect(monday).toHaveLength(6);
  expect(monthGrid(civilMonth("2026-02"), 0)).toHaveLength(4);
  expect(startOfWeek(d("2026-12-03"), 1)).toBe(d("2026-11-30"));
});

test("locales name days through Intl and fall back without formatToParts", () => {
  expect(weekStartFor("en-US")).toBe(0);
  expect(weekStartFor("de-DE")).toBe(1);
  expect(weekStartFor("pt-BR")).toBe(0);
  expect(weekStartFor("fr")).toBe(1);
  const en = resolveCalendarLocale("en-US");
  expect(formatMonthTitle(en, 2026, 8)).toBe("August 2026");
  expect(formatDayLabel(en, d("2026-08-27"), 4)).toBe("Thursday, August 27, 2026");
  expect(formatShortDate(en, d("2026-09-04"))).toBe("Sep 4");
  const pt = resolveCalendarLocale("pt-BR");
  expect(formatMonthTitle(pt, 2026, 8)).toBe("agosto de 2026");
  const de = resolveCalendarLocale("de-DE");
  expect(formatDayLabel(de, d("2026-08-27"), 4)).toBe("Donnerstag, 27. August 2026");
  expect(resolveCalendarLocale("de-DE", 0).firstWeekday).toBe(0);
});

test("locale names survive an engine without Intl", () => {
  const original = globalThis.Intl;
  try {
    // A Hermes build without Intl: every name comes from the fallback tables.
    (globalThis as { Intl?: typeof Intl }).Intl = undefined;
    const fr = resolveCalendarLocale("fr-CA-test");
    expect(fr.monthsLong[7]).toBe("août");
    expect(fr.weekdaysNarrow).toHaveLength(7);
    expect(formatMonthTitle(fr, 2026, 8)).toBe("août 2026");
    expect(weekStartFor("fr-CA-test")).toBe(0);
    const unknown = resolveCalendarLocale("xx-test");
    expect(unknown.monthsLong[0]).toBe("January");
  } finally {
    (globalThis as { Intl?: typeof Intl }).Intl = original;
  }
});

test("single and multiple selection respect disabled days and limits", () => {
  const rules = compileRules({ minimum: d("2026-09-01"), disabledDates: [d("2026-09-10")], disabledWeekdays: [0] });
  expect(selectDay("single", null, d("2026-09-02"), rules)).toEqual({ status: "accepted", value: d("2026-09-02"), event: "selected" });
  expect(selectDay("single", null, d("2026-08-31"), rules)).toMatchObject({ status: "refused", reason: "disabled" });
  expect(selectDay("single", null, d("2026-09-10"), rules)).toMatchObject({ status: "refused" });
  expect(selectDay("single", null, d("2026-09-06"), rules)).toMatchObject({ status: "refused" });
  const limited = compileRules({ maxSelections: 2 });
  const two = [d("2026-09-02"), d("2026-09-03")];
  expect(selectDay("multiple", two, d("2026-09-04"), limited)).toMatchObject({ status: "refused", reason: "max-selections" });
  expect(selectDay("multiple", two, d("2026-09-02"), limited)).toEqual({ status: "accepted", value: [d("2026-09-03")], event: "deselected" });
  expect(selectDay("multiple", [d("2026-09-05")], d("2026-09-01"), limited)).toMatchObject({ value: [d("2026-09-01"), d("2026-09-05")] });
});

test("range selection: start, end, restart, minimum and maximum nights, blocked days", () => {
  const rules = compileRules({ minNights: 2, maxNights: 5, unavailableDates: [d("2026-09-12")] });
  let value: DateRange | null = null;
  const tap = (day: string) => {
    const result = selectDay("range", value, d(day), rules);
    if (result.status === "accepted") value = result.value;
    return result;
  };
  expect(tap("2026-09-04")).toMatchObject({ event: "start", value: { start: "2026-09-04", end: null } });
  expect(tap("2026-09-05")).toMatchObject({ status: "refused", reason: "min-nights" });
  expect(tap("2026-09-06")).toMatchObject({ event: "end", value: { start: "2026-09-04", end: "2026-09-06" } });
  expect(nightsIn(value)).toBe(2);
  expect(tap("2026-09-08")).toMatchObject({ event: "start", value: { start: "2026-09-08", end: null } });
  // 09-12 is booked: a range from 09-08 can end on 09-11 at most.
  expect(endBounds(d("2026-09-08"), rules)).toEqual({ first: d("2026-09-10"), last: d("2026-09-11") });
  expect(tap("2026-09-14")).toMatchObject({ event: "start", value: { start: "2026-09-14", end: null } });
  expect(tap("2026-09-12")).toMatchObject({ status: "refused", reason: "unavailable" });
  expect(tap("2026-09-01")).toMatchObject({ event: "start", value: { start: "2026-09-01", end: null } });
  expect(tap("2026-09-01")).toMatchObject({ event: "cleared", value: null });
  const sameDay = compileRules({ minNights: 0 });
  expect(selectDay("range", { start: d("2026-09-01"), end: null }, d("2026-09-01"), sameDay))
    .toMatchObject({ event: "end", value: { start: "2026-09-01", end: "2026-09-01" } });
});

test("values from code and agents are checked against the same rules", () => {
  const rules = compileRules({ minNights: 1, maximum: d("2026-12-31"), unavailableDates: [d("2026-10-05")] });
  expect(isValueAllowed("range", { start: d("2026-10-01"), end: d("2026-10-04") }, rules)).toBe(true);
  expect(isValueAllowed("range", { start: d("2026-10-01"), end: d("2026-10-06") }, rules)).toBe(false);
  expect(isValueAllowed("range", { start: d("2026-10-01"), end: d("2026-10-01") }, rules)).toBe(false);
  expect(isValueAllowed("single", d("2027-01-01"), rules)).toBe(false);
  expect(isValueAllowed("multiple", [d("2026-10-01"), d("2026-10-01")], rules)).toBe(false);
  expect(parseRangeValue("2026-09-04/2026-09-06")).toEqual({ start: d("2026-09-04"), end: d("2026-09-06") });
  expect(parseRangeValue("2026-09-04/")).toEqual({ start: d("2026-09-04"), end: null });
  expect(parseRangeValue("2026-09-06/2026-09-04")).toBeUndefined();
  expect(parseRangeValue(null)).toBeNull();
  expect(formatRangeValue({ start: d("2026-09-04"), end: d("2026-09-06") })).toBe("2026-09-04/2026-09-06");
});

test("a range cannot cross a blocked day beyond the grid's lookahead", () => {
  const start = d("2026-09-01");
  const blocked = addDays(start, 1_500);
  const end = addDays(blocked, 1);
  const before = addDays(blocked, -1);
  for (const rules of [
    compileRules({ disabledDates: [blocked] }),
    compileRules({ isDateUnavailable: (day) => day === blocked }),
  ]) {
    expect(isValueAllowed("range", { start, end: before }, rules)).toBe(true);
    expect(isValueAllowed("range", { start, end: blocked }, rules)).toBe(false);
    expect(isValueAllowed("range", { start, end }, rules)).toBe(false);
    expect(selectDay("range", { start, end: null }, end, rules))
      .toEqual({ status: "accepted", value: { start: end, end: null }, event: "start" });
    expect(endBounds(start, rules, end).last).toBe(before);
  }
  expect(isValueAllowed("range", { start, end: d("9999-12-31") }, compileRules({}))).toBe(true);
});

test("presets resolve against today and the week start", () => {
  const context = { today: d("2026-12-03"), firstWeekday: 1 as const };
  expect(resolvePreset({ id: "w", label: "Weekend", range: presetRanges.thisWeekend() }, context))
    .toEqual({ start: d("2026-12-04"), end: d("2026-12-06") });
  expect(presetRanges.thisWeekend()({ ...context, today: d("2026-12-05") })).toEqual({ start: d("2026-12-05"), end: d("2026-12-06") });
  expect(presetRanges.lastDays(7)(context)).toEqual({ start: d("2026-11-27"), end: d("2026-12-03") });
  expect(presetRanges.thisWeek()(context)).toEqual({ start: d("2026-11-30"), end: d("2026-12-06") });
  expect(presetRanges.thisMonth()(context)).toEqual({ start: d("2026-12-01"), end: d("2026-12-31") });
  expect(presetRanges.nextMonth()(context)).toEqual({ start: d("2027-01-01"), end: d("2027-01-31") });
  expect(presetValue("single", { start: d("2026-12-04"), end: d("2026-12-06") })).toBe(d("2026-12-04"));
  expect(presetValue("multiple", { start: d("2026-12-04"), end: d("2026-12-06") })).toEqual([d("2026-12-04"), d("2026-12-05"), d("2026-12-06")]);
});

test("summaries collapse the month and fall back without formatRange", () => {
  const en = resolveCalendarLocale("en-US");
  expect(formatRangeSummary({ start: d("2026-09-04"), end: d("2026-09-06") }, en)).toBe("Sep 4 – 6");
  expect(formatRangeSummary({ start: d("2026-09-30"), end: d("2026-10-02") }, en)).toBe("Sep 30 – Oct 2");
  expect(formatRangeSummary({ start: d("2026-09-30"), end: null }, en)).toBe("Sep 30");
  const prototype = Intl.DateTimeFormat.prototype as { formatRange?: unknown };
  const original = prototype.formatRange;
  try {
    prototype.formatRange = undefined;
    expect(formatRangeSummary({ start: d("2026-09-04"), end: d("2026-09-06") }, en)).toBe("Sep 4 – 6");
    expect(formatRangeSummary({ start: d("2026-09-30"), end: d("2026-10-02") }, en)).toBe("Sep 30 – Oct 2");
    expect(formatRangeSummary({ start: d("2026-09-04"), end: d("2026-09-06") }, resolveCalendarLocale("de-DE"))).toBe("4.–6. Sep");
    expect(formatRangeSummary({ start: d("2026-09-04"), end: d("2026-09-06") }, resolveCalendarLocale("pt-BR"))).toBe("4–6 de set.");
  } finally {
    prototype.formatRange = original;
  }
});

test("paging steps months and weeks and stops at the bounds", () => {
  expect(pageStart("paged", d("2026-09-17"), 0)).toBe(d("2026-09-01"));
  expect(pageStart("week", d("2026-09-17"), 1)).toBe(d("2026-09-14"));
  expect(stepPage("paged", d("2026-01-31"), 1, 0)).toBe(d("2026-02-01"));
  expect(stepPage("week", d("2026-09-17"), -1, 1)).toBe(d("2026-09-07"));
  expect(pageInBounds("paged", d("2026-10-01"), { maximum: d("2026-09-30") })).toBe(false);
  expect(pageInBounds("week", d("2026-09-28"), { maximum: d("2026-09-30") })).toBe(true);
});

test("day marks carry statuses and content for the native grid only where needed", () => {
  const marks = buildDayMarks(d("2026-09-01"), d("2026-09-05"), {
    minimum: d("2026-09-02"),
    unavailableDates: [d("2026-09-03")],
    isDateDisabled: (day) => day === d("2026-09-04"),
  }, (day) => (day === d("2026-09-05") ? { subtitle: "€140", subtitleTone: "success", dots: ["accent", "warning", "danger", "muted"] } : undefined));
  expect(marks.dates).toEqual([d("2026-09-03"), d("2026-09-04"), d("2026-09-05")]);
  expect(marks.flags).toEqual([2, 1, 0]);
  expect(marks.subtitles).toEqual(["", "", "€140"]);
  expect(marks.dotCounts).toEqual([0, 0, 3]);
  expect(marks.dotTones).toEqual(["accent", "warning", "danger"]);
  expect(marks.accessibility).toEqual(["", "", "€140"]);
});
