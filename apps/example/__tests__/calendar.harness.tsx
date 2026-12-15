import { ExampleSupport } from "app-examplesupport";
import { Platform } from "nitro-ui-core";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { View, type ViewRef } from "nitro-ui-renderer";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { Calendar, addDays, calendarPrimitive, civilDate, type CivilDate, type DateRange } from "nitro-blocks/calendar";
import { DateRangePicker, dateRangePickerPrimitive } from "nitro-blocks/date-range-picker";
import { TimePicker, civilTime, timePickerPrimitive } from "nitro-blocks/time-picker";

function registryFor() {
  const registry = createAgentRegistry();
  registry.setForeground("route");
  return registry;
}

it("sizes a paged calendar to six rows and a week strip to one", async () => {
  let paged = null as ViewRef | null;
  let week = null as ViewRef | null;
  const mounted = await render(
    <View layout={{ width: 350 }}>
      <View ref={(view) => { paged = view; }}>
        <Calendar.Root label="Month" locale="en-US" today={civilDate("2026-09-01")} />
      </View>
      <View ref={(view) => { week = view; }}>
        <Calendar.Root label="Week" layout="week" locale="en-US" today={civilDate("2026-09-01")} />
      </View>
    </View>,
  );
  await waitFor(() => expect(paged?.getFrame().height).toBeGreaterThan(300));
  await waitFor(() => expect(week?.getFrame().height).toBeGreaterThan(60));
  expect(week?.getFrame().height).toBeLessThan(120);
  await mounted.unmount();
});

it("selects a range through the agent and pages with the controller", async () => {
  const registry = registryFor();
  const api = calendarPrimitive.createApi();
  const changes: (DateRange | null)[] = [];
  const mounted = await render(
    <AgentProvider route="route" registry={registry}>
      <Calendar.Root
        mode="range"
        label="Stay"
        startLabel="Check-in"
        endLabel="Check-out"
        locale="en-US"
        today={civilDate("2026-09-01")}
        minimum={civilDate("2026-09-01")}
        minNights={2}
        unavailableDates={[civilDate("2026-09-12")]}
        formatNights={(nights) => `${nights} nights`}
        onValueChange={(value) => { changes.push(value); }}
        api={api}
      />
    </AgentProvider>,
  );
  const [grid] = registry.query({ role: "grid" });
  const act = (action: string, args?: unknown) => registry.act({ steps: [{ ref: grid!.ref, action, args }] });
  expect(await act("select", "2026-09-04")).toEqual([{ status: "accepted" }]);
  expect(await act("select", "2026-09-05")).toEqual([{ status: "refused" }]);
  expect(await act("select", "2026-09-07")).toEqual([{ status: "accepted" }]);
  await waitFor(() => expect(registry.query({ role: "grid" })[0]?.value).toBe("2026-09-04/2026-09-07"));
  expect(registry.query({ role: "grid" })[0]?.text).toBe("Sep 4 – 7, 3 nights");
  expect(await act("setValue", "2026-09-10/2026-09-14")).toEqual([{ status: "refused" }]);
  expect(api.current?.nextPage()).toBe("accepted");
  expect(api.current?.previousPage()).toBe("accepted");
  expect(api.current?.previousPage()).toBe("refused");
  expect(changes).toEqual([
    { start: "2026-09-04", end: null },
    { start: "2026-09-04", end: "2026-09-07" },
  ]);
  await mounted.unmount();
});

it("refuses oversized multiple-date presets without applying a partial selection", async () => {
  const api = calendarPrimitive.createApi();
  const start = civilDate("2026-09-01");
  const end = addDays(start, 399);
  const changes: (readonly CivilDate[])[] = [];
  const mounted = await render(
    <Calendar.Root
      mode="multiple"
      api={api}
      label="Dates"
      locale="en-US"
      today={start}
      presets={[
        { id: "supported", label: "400 days", range: { start, end } },
        { id: "oversized", label: "401 days", range: { start, end: addDays(end, 1) } },
        { id: "all", label: "All days", range: { start: civilDate("0001-01-01"), end: civilDate("9999-12-31") } },
      ]}
      onValueChange={(value) => { changes.push(value); }}
    />,
  );
  expect(await api.current?.applyPreset("oversized")).toBe("refused");
  expect(await api.current?.applyPreset("all")).toBe("refused");
  expect(changes).toEqual([]);
  expect(await api.current?.applyPreset("supported")).toBe("accepted");
  expect(changes).toHaveLength(1);
  expect(changes[0]).toHaveLength(400);
  expect(changes[0]?.[0]).toBe(start);
  expect(changes[0]?.[399]).toBe(end);
  await mounted.unmount();
});

it("keeps a range sheet open when the draft becomes unavailable, then saves after it is allowed", async () => {
  const support = Platform.OS === "ios" ? new ExampleSupport() : null;
  const registry = registryFor();
  const api = dateRangePickerPrimitive.createApi();
  const field = (blocked: boolean) => (
    <AgentProvider route="route" registry={registry}>
      <DateRangePicker.Root
        label="Trip"
        placeholder="Add dates"
        startLabel="Depart"
        endLabel="Return"
        confirmLabel="Save"
        cancelLabel="Close"
        locale="en-US"
        today={civilDate("2026-09-01")}
        unavailableDates={blocked ? [civilDate("2026-09-05")] : undefined}
        formatNights={(nights) => `${nights} nights`}
        api={api}
      />
    </AgentProvider>
  );
  const mounted = await render(field(false));
  expect(registry.snapshot()[0]?.text).toBe("Add dates");
  expect(api.current?.open()).toBe("accepted");
  await waitFor(() => expect(registry.query({ role: "dialog" })).toHaveLength(1));
  if (support) await waitFor(() => expect(support.presentedControllerName()).toBe("CalendarSheetController"));
  const [sheet] = registry.query({ role: "dialog" });
  const act = (action: string, args?: unknown) => registry.act({ steps: [{ ref: sheet!.ref, action, args }] });
  expect(await act("setRange", "2026-09-04/2026-09-06")).toEqual([{ status: "accepted" }]);
  await mounted.rerender(field(true));
  expect(await act("confirm")).toEqual([{ status: "refused" }]);
  expect(registry.query({ role: "dialog" })).toHaveLength(1);
  if (support) expect(support.presentedControllerName()).toBe("CalendarSheetController");
  await mounted.rerender(field(false));
  expect(await act("confirm")).toEqual([{ status: "accepted" }]);
  await waitFor(() => expect(registry.query({ role: "button", name: "Trip" })[0]?.text).toBe("Sep 4 – 6 · 2 nights"));
  if (support) await waitFor(() => expect(support.presentedControllerName()).toBeUndefined());
  await mounted.unmount();
});

it("drafts a time in the native field picker and commits it on confirmation", async () => {
  const registry = registryFor();
  const api = timePickerPrimitive.createApi();
  const values: string[] = [];
  const mounted = await render(
    <AgentProvider route="route" registry={registry}>
      <TimePicker.Root
        label="Start"
        placeholder="Choose"
        confirmLabel="Done"
        cancelLabel="Cancel"
        locale="en-US"
        hourCycle="h12"
        minuteInterval={15}
        minimum={civilTime("08:00")}
        maximum={civilTime("18:00")}
        api={api}
        onValueChange={(value, details) => { values.push(`${value}:${details.source}`); }}
      />
    </AgentProvider>,
  );
  expect(registry.snapshot()[0]?.text).toBe("Choose");
  expect(api.current?.open()).toBe("accepted");
  await waitFor(() => expect(registry.query({ role: "dialog" })).toHaveLength(1));
  const [dialog] = registry.query({ role: "dialog" });
  const act = (action: string, args?: unknown) => registry.act({ steps: [{ ref: dialog!.ref, action, args }] });
  expect(await act("setTime", "09:10")).toEqual([{ status: "refused" }]);
  expect(await act("setTime", "19:00")).toEqual([{ status: "refused" }]);
  expect(await act("setTime", "09:15")).toEqual([{ status: "accepted" }]);
  expect(await act("confirm")).toEqual([{ status: "accepted" }]);
  await waitFor(() => expect(registry.snapshot()[0]?.text).toBe("9:15 AM"));
  expect(values).toEqual(["09:15:agent"]);
  await mounted.unmount();
});

it("embeds the wheels and the compact control without a draft", async () => {
  const api = timePickerPrimitive.createApi();
  const values: (string | null)[] = [];
  const mounted = await render(
    <View>
      <TimePicker.Root label="Lap" placeholder="Choose" confirmLabel="Done" cancelLabel="Cancel" variant="wheels"
        seconds hourCycle="h23" defaultValue={civilTime("00:01:30")} api={api}
        onValueChange={(value) => { values.push(value); }} />
      <TimePicker.Root label="Wake" placeholder="Choose" confirmLabel="Done" cancelLabel="Cancel" variant="compact"
        defaultValue={civilTime("07:15")} />
      <TimePicker.Root label="Dinner" placeholder="Choose" confirmLabel="Done" cancelLabel="Cancel" variant="inline"
        defaultValue={civilTime("19:30")} />
    </View>,
  );
  expect(api.current?.open()).toBe("accepted");
  expect(await api.current?.setTime(civilTime("00:02:45"))).toBe("accepted");
  expect(values).toEqual(["00:02:45"]);
  await mounted.unmount();
});
