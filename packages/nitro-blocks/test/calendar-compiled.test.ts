import { afterEach, expect, test } from "bun:test";
import { createElement, useState, type ReactNode } from "react";
import { createRegistry } from "../src/agent/registry";
import { addDays, civilDate } from "../src/components/calendar/civil";
import { calendarPrimitive } from "../src/components/calendar/primitive";
import { dateRangePickerPrimitive } from "../src/components/date-range-picker/primitive";
import type { DateRangePickerProps } from "../src/components/date-range-picker";
import { civilTime, timePickerPrimitive } from "../src/components/time-picker/primitive";
import { compileForRenderTest } from "./compiled-renderer";

const { components, render, flush, nativeProps, takeNativeCalls } = await compileForRenderTest<{
  AgentProvider: typeof import("../src/agent").AgentProvider;
  Calendar: typeof import("../src/components/calendar").Calendar;
  DateRangePicker: typeof import("../src/components/date-range-picker").DateRangePicker;
  ThemeProvider: typeof import("../src/theme").ThemeProvider;
  createTheme: typeof import("../src/theme").createTheme;
  TimePicker: typeof import("../src/components/time-picker").TimePicker;
}>(`
  export { AgentProvider } from "../src/agent";
  export { Calendar } from "../src/components/calendar/calendar";
  export { DateRangePicker } from "../src/components/date-range-picker/date-range-picker";
  export { ThemeProvider, createTheme } from "../src/theme";
  export { TimePicker } from "../src/components/time-picker/time-picker";
`);

const { AgentProvider, Calendar, DateRangePicker, ThemeProvider, TimePicker, createTheme } = components;
const d = civilDate;

function mount(children: ReactNode) {
  const registry = createRegistry();
  registry.setForeground("screen");
  render(createElement(AgentProvider, { registry, route: "screen", children }));
  return registry;
}

afterEach(() => render(null));

type GridProps = {
  rangeStart?: string;
  rangeEnd?: string;
  rangeEndFirst?: string;
  rangeEndLast?: string;
  selectedDates: string[];
  anchorDate: string;
  anchorRevision: number;
  markDates: string[];
  markFlags: number[];
  markSubtitles: string[];
  marksRevision: number;
  firstWeekday: number;
  weekdaySymbols: string[];
  monthTitlePattern: string;
  showsSubtitles: boolean;
  onSelectDay?: (date: string, origin: string) => void;
  onVisibleRangeChange?: (first: string, last: string) => void;
  onPageChange?: (first: string) => void;
};

const grid = () => nativeProps("KitCalendar") as GridProps;

test("a range calendar takes taps from the grid and draws the range natively", async () => {
  const changes: string[] = [];
  const registry = mount(createElement(Calendar.Root, {
    mode: "range",
    label: "Stay",
    startLabel: "Check-in",
    endLabel: "Check-out",
    locale: "en-US",
    today: d("2026-09-01"),
    minNights: 2,
    unavailableDates: [d("2026-09-12")],
    getDayContent: (day: string) => (day === "2026-09-05" ? { subtitle: "€120", subtitleTone: "success" as const } : undefined),
    formatNights: (nights: number) => `${nights} nights`,
    onValueChange: (value: unknown, details: { source: string }) => {
      changes.push(`${JSON.stringify(value)}:${details.source}`);
    },
    agentId: "stay",
  }));
  expect(grid().anchorDate).toBe("2026-09-01");
  expect(grid().firstWeekday).toBe(0);
  expect(grid().weekdaySymbols).toEqual(["S", "M", "T", "W", "T", "F", "S"]);
  expect(grid().showsSubtitles).toBe(true);
  expect(grid().markDates).toContain("2026-09-12");
  expect(grid().markSubtitles[grid().markDates.indexOf("2026-09-05")]).toBe("€120");

  takeNativeCalls();
  await flush(async () => grid().onSelectDay?.("2026-09-04", "touch"));
  await Promise.resolve();
  expect(grid().rangeStart).toBe("2026-09-04");
  expect(grid().rangeEnd).toBeUndefined();
  // While the end is open, the grid dims days that cannot end the range.
  expect(grid().rangeEndFirst).toBe("2026-09-06");
  expect(grid().rangeEndLast).toBe("2026-09-11");
  expect(takeNativeCalls()).toEqual(["selection"]);

  await flush(async () => grid().onSelectDay?.("2026-09-07", "accessibility"));
  await Promise.resolve();
  expect(grid().rangeEnd).toBe("2026-09-07");
  expect(takeNativeCalls()).toEqual([]);
  expect(changes).toEqual([
    `{"start":"2026-09-04","end":null}:user`,
    `{"start":"2026-09-04","end":"2026-09-07"}:user`,
  ]);

  const [control] = registry.query({ role: "grid" });
  expect(control?.value).toBe("2026-09-04/2026-09-07");
  expect(control?.text).toBe("Sep 4 – 7, 3 nights");
  const act = (action: string, args?: unknown) => registry.act({ steps: [{ ref: control!.ref, action, args }] });
  expect(await act("setValue", "2026-09-10/2026-09-13")).toEqual([{ status: "refused" }]);
  expect(await act("setValue", "2026-10-01/2026-10-04")).toEqual([{ status: "accepted" }]);
  expect(grid().rangeStart).toBe("2026-10-01");
  expect(grid().anchorDate).toBe("2026-10-01");
  expect(await act("clear")).toEqual([{ status: "accepted" }]);
  expect(grid().rangeStart).toBeUndefined();
});

test("the controller pages, applies presets and reports native page changes", async () => {
  const api = calendarPrimitive.createApi();
  const pages: string[] = [];
  mount(createElement(Calendar.Root, {
    label: "Meeting",
    locale: "de-DE",
    today: d("2026-12-03"),
    maximum: d("2027-01-31"),
    presets: [{ id: "tomorrow", label: "Morgen", range: ({ today }: { today: string }) => ({ start: addOne(today), end: addOne(today) }) }],
    onVisibleDateChange: (first: string, details: { source: string }) => pages.push(`${first}:${details.source}`),
    api,
  }));
  expect(grid().firstWeekday).toBe(1);
  expect(grid().monthTitlePattern).toBe("{month} {year}");
  const revision = grid().anchorRevision;
  flush(() => expect(api.current?.nextPage()).toBe("accepted"));
  expect(grid().anchorDate).toBe("2027-01-01");
  expect(grid().anchorRevision).toBe(revision + 1);
  flush(() => expect(api.current?.nextPage()).toBe("refused"));
  // A swipe settles on a page: no new anchor revision, the owner hears about it.
  flush(() => grid().onPageChange?.("2026-12-01"));
  expect(grid().anchorRevision).toBe(revision + 1);
  expect(pages).toEqual(["2027-01-01:api", "2026-12-01:user"]);
  await flush(async () => expect(await api.current?.applyPreset("tomorrow")).toBe("accepted"));
  expect(grid().selectedDates).toEqual(["2026-12-04"]);
  // Marks follow the window the grid reports.
  flush(() => grid().onVisibleRangeChange?.("2026-11-01", "2027-01-31"));
  expect(grid().marksRevision).toBeGreaterThan(0);
});

test("multiple presets select all 400 days or refuse the entire preset", async () => {
  const api = calendarPrimitive.createApi();
  const start = d("2026-01-01");
  const end = addDays(start, 399);
  const changes: (readonly string[])[] = [];
  mount(createElement(Calendar.Root, {
    mode: "multiple", label: "Dates", today: start, api,
    presets: [
      { id: "limit", label: "400 days", range: { start, end } },
      { id: "over", label: "401 days", range: { start, end: addDays(end, 1) } },
      { id: "all", label: "All days", range: { start: d("0001-01-01"), end: d("9999-12-31") } },
    ],
    onValueChange: (value: readonly string[]) => { changes.push(value); },
  }));
  await flush(async () => expect(await api.current?.applyPreset("limit")).toBe("accepted"));
  const selected = grid().selectedDates;
  expect(selected).toHaveLength(400);
  expect(selected[0]).toBe(start);
  expect(selected.at(-1)).toBe(end);
  await flush(async () => expect(await api.current?.applyPreset("over")).toBe("refused"));
  await flush(async () => expect(await api.current?.applyPreset("all")).toBe("refused"));
  expect(grid().selectedDates).toEqual(selected);
  expect(changes).toEqual([selected]);
});

test("controlled calendar paging restores ignored swipes and waits for navigation to be accepted", () => {
  const api = calendarPrimitive.createApi();
  const requests: string[] = [];
  function Owner({ accept }: { accept: boolean }) {
    const [page, setPage] = useState(d("2026-09-05"));
    return createElement(Calendar.Root, {
      label: "Stay", visibleDate: page, api,
      onVisibleDateChange(next, details) {
        requests.push(`${next}:${details.source}`);
        if (accept) setPage(next);
      },
    });
  }
  render(createElement(Owner, { accept: false }));
  const initialRevision = grid().anchorRevision;
  flush(() => expect(api.current?.nextPage()).toBe("accepted"));
  expect(grid().anchorDate).toBe("2026-09-01");
  expect(grid().anchorRevision).toBe(initialRevision);
  flush(() => grid().onPageChange?.("2026-08-01"));
  expect(grid().anchorDate).toBe("2026-09-01");
  expect(grid().anchorRevision).toBe(initialRevision + 1);
  render(createElement(Owner, { accept: true }));
  flush(() => grid().onPageChange?.("2026-08-01"));
  expect(grid().anchorDate).toBe("2026-08-01");
  expect(grid().anchorRevision).toBe(initialRevision + 1);
  flush(() => expect(api.current?.previousPage()).toBe("accepted"));
  expect(grid().anchorDate).toBe("2026-07-01");
  expect(grid().anchorRevision).toBe(initialRevision + 2);
  expect(requests).toEqual(["2026-10-01:api", "2026-08-01:user", "2026-08-01:user", "2026-07-01:api"]);
});

test("an inline range draft resets when its controlled value is replaced or cleared", async () => {
  const months = { today: d("2026-09-01"), locale: "en-US" };
  const changes: DateRangePickerProps["value"][] = [];
  const picker = (value: DateRangePickerProps["value"]) => createElement(DateRangePicker.Root, {
    ...months, label: "Stay", placeholder: "Dates", startLabel: "Arrival", endLabel: "Departure",
    confirmLabel: "Save", cancelLabel: "Close", presentation: "inline", value,
    onValueChange: (range) => { changes.push(range); },
  });
  const original = { start: d("2026-09-02"), end: d("2026-09-03") };
  const replacement = { start: d("2026-09-10"), end: d("2026-09-12") };
  render(picker(original));
  await flush(async () => grid().onSelectDay?.("2026-09-07", "touch"));
  expect(grid().rangeStart).toBe("2026-09-07");
  expect(grid().rangeEnd).toBeUndefined();
  render(picker({ ...original }));
  expect(grid().rangeStart).toBe("2026-09-07");
  render(picker(replacement));
  expect(grid().rangeStart).toBe(replacement.start);
  expect(grid().rangeEnd).toBe(replacement.end);
  await flush(async () => grid().onSelectDay?.("2026-09-14", "touch"));
  expect(grid().rangeStart).toBe("2026-09-14");
  render(picker(null));
  expect(grid().rangeStart).toBeUndefined();
  await flush(async () => grid().onSelectDay?.("2026-09-16", "touch"));
  expect(grid().rangeStart).toBe("2026-09-16");
  expect(grid().rangeEnd).toBeUndefined();
  expect(changes).toEqual([]);
});

test("a range sheet keeps its draft when current bounds or unavailable dates refuse confirmation", async () => {
  const api = dateRangePickerPrimitive.createApi();
  const changes: DateRangePickerProps["value"][] = [];
  const picker = (rules: Pick<DateRangePickerProps, "maximum" | "unavailableDates"> = {}) =>
    createElement(DateRangePicker.Root, {
      label: "Stay", placeholder: "Dates", startLabel: "Arrival", endLabel: "Departure",
      confirmLabel: "Save", cancelLabel: "Close", today: d("2026-09-01"), api, ...rules,
      onValueChange: (range) => { changes.push(range); },
    });
  const range = { start: d("2026-09-02"), end: d("2026-09-06") };
  render(picker());
  flush(() => expect(api.current?.open()).toBe("accepted"));
  await flush(async () => expect(await api.current?.setRange(range)).toBe("accepted"));
  for (const rules of [{ maximum: d("2026-09-05") }, { unavailableDates: [d("2026-09-04")] }]) {
    render(picker(rules));
    await flush(async () => expect(await api.current?.confirm("user")).toBe("refused"));
    expect(nativeProps("KitCalendarSheet")?.open).toBe(true);
    expect(grid().rangeEnd).toBe(range.end);
    expect(changes).toEqual([]);
  }
  render(picker());
  await flush(async () => expect(await api.current?.confirm("user")).toBe("accepted"));
  expect(nativeProps("KitCalendarSheet")?.open).toBe(false);
  expect(changes).toEqual([range]);
});

test("the date and time families apply theme parts, variants and sizes before instance styles", () => {
  const theme = createTheme({
    components: {
      calendar: { variants: { week: { grid: { layout: { height: 110 } } } } },
      dateRangePicker: { sizes: { compact: { trigger: { layout: { minHeight: 55 } } } } },
      timePicker: { parts: { trigger: { layout: { minHeight: 63 }, text: { fontWeight: "bold" } } } },
    },
  });
  render(createElement(ThemeProvider, { scheme: "light", theme },
    createElement(Calendar.Root, { label: "Week", layout: "week" }),
    createElement(DateRangePicker.Root, {
      label: "Stay", placeholder: "Dates", startLabel: "Arrival", endLabel: "Departure",
      confirmLabel: "Save", cancelLabel: "Close", size: "compact",
    }),
    createElement(TimePicker.Root, {
      label: "Start", placeholder: "Choose", confirmLabel: "Done", cancelLabel: "Cancel",
      styles: { trigger: () => ({ layout: { minHeight: 70 } }) },
    }),
  ));
  expect(nativeProps("KitCalendar")?.layout).toMatchObject({ height: 110 });
  expect(nativeProps("KitSemantics", "Stay")?.layout).toMatchObject({ minHeight: 55 });
  expect(nativeProps("KitTimePicker")?.layout).toMatchObject({ minHeight: 70 });
  expect(nativeProps("KitTimePicker")?.fontWeight).toBe("bold");
});

function addOne(day: string) {
  const next = new Date(`${day}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10) as ReturnType<typeof civilDate>;
}

type TimeHost = {
  open: boolean;
  time?: string;
  disabled: boolean;
  minimum?: string;
  maximum?: string;
  displayValue: string;
  hourCycle: string;
  onOpen?: () => void;
  onTime?: (time: string) => void;
  onConfirm?: (time: string) => void;
};

test("a bounded time field rejects a stale draft and refuses to open without valid slots", async () => {
  const api = timePickerPrimitive.createApi();
  const changes: string[] = [];
  const picker = (minuteInterval: 5 | 15, maximum: string) => createElement(TimePicker.Root, {
    label: "Start", placeholder: "Choose", confirmLabel: "Done", cancelLabel: "Cancel",
    defaultValue: civilTime("08:00"), minimum: civilTime("08:07"), maximum: civilTime(maximum),
    minuteInterval, api, onValueChange: (value) => { changes.push(String(value)); },
  });
  const host = () => nativeProps("KitTimePicker") as TimeHost;
  render(picker(5, "18:07"));
  flush(() => expect(api.current?.open()).toBe("accepted"));
  expect(host().time).toBe("08:10:00");
  render(picker(15, "18:07"));
  expect(host().minimum).toBe("08:15:00");
  expect(host().maximum).toBe("18:00:00");
  await flush(async () => expect(await api.current?.confirm()).toBe("refused"));
  await flush(async () => host().onConfirm?.("08:07:00"));
  expect(changes).toEqual(["08:15"]);
  render(picker(15, "08:14"));
  expect(host().disabled).toBe(true);
  flush(() => expect(api.current?.open()).toBe("refused"));
  expect(host().open).toBe(false);
});

test("a field time picker drafts, snaps to its interval and commits on confirmation", async () => {
  const api = timePickerPrimitive.createApi();
  const values: string[] = [];
  const registry = mount(createElement(TimePicker.Root, {
    label: "Start",
    placeholder: "Choose",
    confirmLabel: "Done",
    cancelLabel: "Cancel",
    locale: "en-US",
    minuteInterval: 15,
    minimum: "08:00",
    maximum: "18:00",
    api,
    onValueChange: (value: string | null, details: { source: string }) => values.push(`${value}:${details.source}`),
  } as never));
  const host = () => nativeProps("KitTimePicker") as TimeHost;
  expect(host().displayValue).toBe("Choose");
  expect(host().hourCycle).toBe("h12");
  flush(() => expect(api.current?.open()).toBe("accepted"));
  expect(host().open).toBe(true);
  flush(() => host().onTime?.("19:20:00"));
  expect(host().time).toBe("18:00:00");
  flush(() => host().onTime?.("09:08:00"));
  expect(host().time).toBe("09:15:00");
  await flush(async () => host().onConfirm?.("09:08:00"));
  await Promise.resolve();
  expect(values).toEqual(["09:15:user"]);
  expect(host().open).toBe(false);
  expect(host().displayValue).toBe("9:15 AM");
  const [field] = registry.query({ name: "Start" });
  expect(field?.value).toBe("09:15");
});

test("embedded time pickers commit every change and refuse times off the interval", async () => {
  const api = timePickerPrimitive.createApi();
  const values: string[] = [];
  mount(createElement(TimePicker.Root, {
    label: "Lap",
    placeholder: "Choose",
    confirmLabel: "Done",
    cancelLabel: "Cancel",
    variant: "inline",
    seconds: true,
    hourCycle: "h23",
    minuteInterval: 5,
    api,
    onValueChange: (value: string | null) => values.push(String(value)),
  } as never));
  await flush(async () => expect(await api.current?.setTime("00:01:30" as never)).toBe("refused"));
  await flush(async () => expect(await api.current?.setTime("00:05:30" as never)).toBe("accepted"));
  await flush(async () => (nativeProps("KitTimePicker") as TimeHost).onTime?.("00:10:42"));
  expect(values).toEqual(["00:05:30", "00:10:42"]);
  expect(api.current?.open()).toBe("accepted");
});
