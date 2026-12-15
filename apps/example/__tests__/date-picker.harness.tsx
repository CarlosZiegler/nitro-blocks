import { ExampleSupport } from "app-examplesupport";
import { Platform } from "nitro-ui-core";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { ThemeProvider } from "nitro-blocks/theme";
import { DatePicker, civilDate, datePickerPrimitive, type CivilDate } from "nitro-blocks/date-picker";

it("renders and confirms one bounded civil date through the native picker controller", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("route");
  const api = datePickerPrimitive.createApi();
  const calls: string[] = [];
  const mounted = await render(
    <AgentProvider route="route" registry={registry}>
      <DatePicker.Root
        label="Due date"
        placeholder="Choose"
        confirmLabel="Done"
        cancelLabel="Cancel"
        defaultValue={civilDate("2026-11-01")}
        minimum={civilDate("2026-11-01")}
        maximum={civilDate("2026-11-30")}
        locale="en-US"
        api={api}
        onValueChange={(date, details) => {
          calls.push(`${date}:${details.source}`);
        }}
      />
    </AgentProvider>,
  );
  expect(registry.snapshot()[0]?.text).toBe("Nov 1, 2026");
  expect(api.current?.open()).toBe("accepted");
  await waitFor(() => expect(registry.query({ role: "dialog" })).toHaveLength(1));
  const [dialog] = registry.query({ role: "dialog" });
  const execute = (action: string, args?: string) =>
    registry.act({ steps: [{ ref: dialog.ref, action, args }] });
  // Draft wheel positions accept out-of-bounds dates so year/month wheels change
  // independently; the confirm action is where bounds are enforced.
  expect(await execute("setDate", "2026-10-31")).toEqual([{ status: "accepted" }]);
  expect(await execute("confirm")).toEqual([{ status: "refused" }]);
  expect(await execute("setDate", "2026-11-20")).toEqual([{ status: "accepted" }]);
  expect(calls).toEqual([]);
  expect(await execute("confirm")).toEqual([{ status: "accepted" }]);
  await waitFor(() => expect(registry.snapshot()[0]?.text).toBe("Nov 20, 2026"));
  expect(await execute("confirm")).toEqual([{ status: "stale-ref" }]);
  expect(calls).toEqual(["2026-11-20:agent"]);
  await mounted.unmount();
});

it("keeps a controlled native picker open when confirmation is vetoed", async () => {
  const api = datePickerPrimitive.createApi();
  const registry = createAgentRegistry();
  registry.setForeground("route");
  const changes: string[] = [];
  const first = civilDate("2026-11-01");
  const next = civilDate("2026-11-15");
  const options = { label: "Due date", placeholder: "Choose", confirmLabel: "Done", cancelLabel: "Cancel" };
  function example(disabled: boolean) {
    return (
      <AgentProvider route="route" registry={registry}>
        <DatePicker.Root {...options} api={api} value={first} disabled={disabled}
          minimum={first}
          styles={{ trigger: ({ state, tokens }) => ({ style: { background: state.open ? tokens.colors.overlay : tokens.colors.fieldBackground } }) }}
          onValueChange={(date, details) => {
            changes.push(`${date}:${details.source}`);
            details.preventDefault();
          }}
        />
      </AgentProvider>
    );
  }
  const mounted = await render(example(true));
  expect(api.current?.open()).toBe("disabled");
  await mounted.rerender(example(false));
  expect(api.current?.open()).toBe("accepted");
  expect(api.current?.setDate(next)).toBe("accepted");
  expect(await api.current?.confirm("agent")).toBe("refused");
  await waitFor(() => expect(registry.query({ role: "dialog" })[0]?.value).toBe(first));
  expect(changes).toEqual(["2026-11-15:agent"]);
  expect(api.current?.cancel()).toBe("accepted");
  await mounted.unmount();
});

type Spin = { field: "year" | "month" | "day"; value: number; expected: string; inBounds?: boolean };
type Sequence = { name: string; start: string; minimum?: string; maximum?: string; spins: Spin[] };

// iOS: each step turns one component of the UIDatePicker's wheel (its UIPickerView) to a row.
// UIDatePicker itself composes the date from the three wheels, keeps the untouched fields,
// clamps the day when the target month is shorter and sends its own change event. The kit
// must not snap to minimum/maximum while the user spins.
// ios/NitroUIUITests/DatePickerWheelUITests.swift turns the month wheel with a real XCUITest
// gesture in the example app (`pnpm --filter example test:ios-ui`).
const iosSequences: Sequence[] = [
  {
    name: "bounded year-only then month-only change",
    start: "2026-12-15",
    minimum: "2026-12-01",
    maximum: "2027-01-31",
    spins: [
      { field: "year", value: 2027, expected: "2027-12-15", inBounds: false },
      { field: "month", value: 1, expected: "2027-01-15", inBounds: true },
    ],
  },
  {
    name: "month-only change keeps the day",
    start: "2027-03-15",
    spins: [
      { field: "month", value: 7, expected: "2027-07-15" },
      { field: "year", value: 2030, expected: "2030-07-15" },
      { field: "month", value: 2, expected: "2030-02-15" },
    ],
  },
  {
    name: "leap day across year-only changes",
    start: "2024-02-29",
    spins: [
      { field: "year", value: 2025, expected: "2025-02-28" },
      { field: "year", value: 2028, expected: "2028-02-28" },
      { field: "day", value: 29, expected: "2028-02-29" },
      { field: "year", value: 2100, expected: "2100-02-28" },
      { field: "year", value: 2000, expected: "2000-02-28" },
    ],
  },
  {
    name: "day 31 across month-only changes into short months",
    start: "2027-01-31",
    spins: [
      { field: "month", value: 2, expected: "2027-02-28" },
      { field: "month", value: 3, expected: "2027-03-28" },
      { field: "day", value: 31, expected: "2027-03-31" },
      { field: "month", value: 4, expected: "2027-04-30" },
      { field: "month", value: 12, expected: "2027-12-30" },
    ],
  },
  {
    name: "day 31 into a leap February",
    start: "2028-01-31",
    spins: [{ field: "month", value: 2, expected: "2028-02-29" }],
  },
];

// Android shows the calendar-mode DatePicker. A year step taps the header year and then the
// year's row; the platform keeps month and day and clamps Feb 29 itself. A month step presses
// the previous/next arrow until the grid shows that month, which selects no day. A day step
// touches the day cell of the shown month.
const androidSequences: Sequence[] = [
  {
    name: "bounded year change, then a month page and a day tap",
    start: "2026-12-15",
    minimum: "2026-12-01",
    maximum: "2027-01-31",
    spins: [
      { field: "year", value: 2027, expected: "2027-12-15", inBounds: false },
      { field: "month", value: 1, expected: "2027-12-15", inBounds: false },
      { field: "day", value: 15, expected: "2027-01-15", inBounds: true },
    ],
  },
  {
    name: "paging months keeps the selected day until one is tapped",
    start: "2027-03-15",
    spins: [
      { field: "month", value: 7, expected: "2027-03-15" },
      { field: "day", value: 15, expected: "2027-07-15" },
      { field: "year", value: 2030, expected: "2030-07-15" },
    ],
  },
  {
    name: "leap day across year changes",
    start: "2024-02-29",
    spins: [
      { field: "year", value: 2025, expected: "2025-02-28" },
      { field: "year", value: 2028, expected: "2028-02-28" },
      { field: "day", value: 29, expected: "2028-02-29" },
      { field: "year", value: 2100, expected: "2100-02-28" },
      { field: "year", value: 2000, expected: "2000-02-28" },
    ],
  },
  {
    name: "day 31 paged into February, then a year change into a leap year",
    start: "2027-01-31",
    spins: [
      { field: "month", value: 2, expected: "2027-01-31" },
      { field: "day", value: 28, expected: "2027-02-28" },
      { field: "year", value: 2028, expected: "2028-02-28" },
      { field: "day", value: 29, expected: "2028-02-29" },
      { field: "year", value: 2029, expected: "2029-02-28" },
    ],
  },
];

const wheelSequences = Platform.OS === "ios" ? iosSequences : androidSequences;
const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Whether the picker's own views (wheel titles or calendar header) show this YYYY-MM-DD day. */
function shows(text: string | undefined, day: string) {
  if (!text) return false;
  const [year, month, date] = day.split("-").map(Number);
  const number = (value: number) => new RegExp(`(^|\\D)${value}(\\D|$)`).test(text);
  return text.includes(monthNames[month - 1]) && number(date) && number(year);
}

// The Android dialog and the iOS sheet build different themed views per scheme.
const wheelCases = wheelSequences.flatMap((sequence) =>
  (["light", "dark"] as const).map((scheme) => ({ sequence, scheme })),
);

for (const { sequence, scheme } of wheelCases) {
  it(`operates one native date field at a time (${scheme}): ${sequence.name}`, async () => {
    const support = new ExampleSupport();
    const registry = createAgentRegistry();
    registry.setForeground("route");
    const api = datePickerPrimitive.createApi();
    const confirmed: string[] = [];
    // Reduced motion presents and dismisses without animation, so consecutive tests never race
    // a dismissing sheet.
    const mounted = await render(
      <ThemeProvider scheme={scheme} reducedMotion>
        <AgentProvider route="route" registry={registry}>
          <DatePicker.Root
            label="Wheel date"
            placeholder="Choose"
            confirmLabel="Done"
            cancelLabel="Cancel"
            defaultValue={civilDate(sequence.start)}
            minimum={sequence.minimum ? civilDate(sequence.minimum) : undefined}
            maximum={sequence.maximum ? civilDate(sequence.maximum) : undefined}
            api={api}
            onValueChange={(date) => {
              if (date) confirmed.push(date);
            }}
          />
        </AgentProvider>
      </ThemeProvider>,
    );
    try {
      // An earlier test in this file dismisses its picker with animation; UIKit cannot present
      // a new sheet until that dismissal ends.
      await new Promise<void>((resolve) => setTimeout(() => resolve(), 700));
      expect(api.current?.open()).toBe("accepted");
      await waitFor(() => expect(support.presentedDatePickerValue()).toBe(sequence.start), { timeout: 5000 });
      const draft = () => registry.query({ role: "dialog" })[0]?.value;
      for (const spin of sequence.spins) {
        // Android pages one month per call and returns true once the target month shows.
        await waitFor(() => expect(support.spinDatePicker(spin.field, spin.value)).toBe(true), { timeout: 5000 });
        // The platform composed (and, for a shorter month, clamped) the day; the helper only
        // operated one control. Its own views show the same day.
        await waitFor(() => expect(support.presentedDatePickerValue()).toBe(spin.expected), { timeout: 5000 });
        await waitFor(() => expect(shows(support.presentedDatePickerText(), spin.expected)).toBe(true));
        await waitFor(() => expect(draft()).toBe(spin.expected));
        // The JS round trip writes the same day back instead of resetting the wheels.
        await waitFor(() => expect(support.presentedDatePickerValue()).toBe(spin.expected));
        if (spin.inBounds === false) {
          expect(await api.current?.confirm()).toBe("refused");
          expect(draft()).toBe(spin.expected);
        }
      }
      const last = sequence.spins.at(-1)!;
      if (last.inBounds !== false) {
        expect(await api.current?.confirm()).toBe("accepted");
        expect(confirmed).toEqual([last.expected as CivilDate]);
      }
    } finally {
      api.current?.cancel();
      await waitFor(() => expect(support.presentedDatePickerValue()).toBeUndefined(), { timeout: 5000 });
      await mounted.unmount();
    }
    // Month pages and the year list settle with platform animations between steps.
  }, 20000);
}
