import { expect, it, render, waitFor } from "nitro-ui-harness";
import { ScrollView, ScrollViewContent, Text } from "nitro-ui-renderer";
import {
  PressableFeedback,
  type PressFeedback,
} from "nitro-blocks/pressable-feedback";
import { defaultTokens } from "nitro-blocks/theme";
import { PressableHost } from "../../../packages/nitro-blocks/src/native/actions/pressable-host";
import { PressTrackerProbe } from "../../../packages/nitro-blocks/src/native/actions/PressTrackerProbe.nitro";
import { capturePressables } from "./pressable-hosts";

// PressTrackerProbe drives the UIKit touch tracker directly; Android has no equivalent probe.
it("returns to rest when the look changes during a press", async () => {
  const captured = capturePressables();
  try {
    function example(feedback: PressFeedback, disabled = false, key = "first") {
      return (
        <PressableFeedback.Root key={key} label="Card" feedback={feedback} disabled={disabled} onPress={() => {}}>
          <Text>{"Card"}</Text>
        </PressableFeedback.Root>
      );
    }
    const probe = new PressTrackerProbe();
    const mounted = await render(example("scale"));
    const host = captured.last();
    expect(probe.step(host, "begin", 1, 1)).toBe(true);
    await mounted.rerender(example("none"));
    expect(probe.step(host, "end", 1, 1)).toBe(true);
    // A finished tap stays pressed for a moment, then returns to rest.
    await waitFor(() => expect(host.scale.x).toBeCloseTo(1));

    await mounted.rerender(example("opacity", false, "second"));
    const next = captured.last();
    // The model opacity changes immediately, even while the layer is still animating.
    next.onPressedChange?.(true);
    next.onPressedChange?.(false);
    expect(probe.step(next, "animating-opacity", 0, 0)).toBe(true);
    expect(probe.step(next, "begin", 1, 1)).toBe(true);
    expect(probe.step(next, "animating-opacity", 0, 0)).toBe(false);
    await mounted.rerender(example("opacity", true, "second"));
    expect(next.opacity).toBeCloseTo(defaultTokens.light.opacity.disabled);
    expect(probe.step(next, "animating-opacity", 0, 0)).toBe(false);
    expect(probe.step(next, "end", 1, 1)).toBe(false);
    await mounted.rerender(example("scale", false, "second"));
    expect(probe.step(next, "begin", 1, 1)).toBe(true);
    expect(next.scale.x).toBeCloseTo(defaultTokens.light.motion.pressedScale);
    await mounted.rerender(example("scale", true, "second"));
    expect(next.scale.x).toBeCloseTo(1);
  } finally {
    captured.restore();
  }
});

it("tracks a tap in the expanded native hit area with drag-out slack and reentry", async () => {
  const captured = capturePressables();
  try {
    const events: (boolean | string)[] = [];
    const probe = new PressTrackerProbe();
    const example = (label: string) => (
      <PressableHost
        key={label}
        label={label}
        layout={{ width: 24, height: 24 }}
        onPressedChange={(pressed) => events.push(pressed)}
        onPress={(isTouch) => events.push(isTouch ? "tap" : "accessibility")}
      />
    );
    const mounted = await render(example("Compact"));
    const step = (phase: string, x = 12) => probe.step(captured.last(), phase, x, 12);
    expect(step("begin", -11)).toBe(false);
    expect(step("begin", -9)).toBe(true);
    expect(step("move", -41)).toBe(true);
    expect(events).toEqual([true]);
    expect(step("move", -43)).toBe(true);
    expect(step("move", -41)).toBe(true);
    expect(step("end", -41)).toBe(true);
    // The tap that re-entered just now stays pressed briefly after it is delivered.
    expect(events).toEqual([true, false, true]);
    await waitFor(() => expect(events).toEqual([true, false, true, "tap", false]));

    await mounted.rerender(example("Other compact action"));
    expect(step("begin")).toBe(true);
    expect(step("end", -43)).toBe(true);
    expect(step("recognized")).toBe(false);
    // Lifting outside the slack cancels at once: there is no tap to show.
    expect(events).toEqual([true, false, true, "tap", false, true, false]);
  } finally {
    captured.restore();
  }
});

it("claims a held touch once and releases feedback on lift", async () => {
  const captured = capturePressables();
  try {
    const events: (boolean | string)[] = [];
    const probe = new PressTrackerProbe();
    await render(
      <ScrollView layout={{ height: 120 }}>
        <ScrollViewContent layout={{ height: 240 }}>
          <PressableHost
            label="Hold"
            layout={{ width: 44, height: 44 }}
            longPressDuration={0.13}
            onPressedChange={(pressed) => events.push(pressed)}
            onPress={() => events.push("tap")}
            onLongPress={(isTouch) => events.push(isTouch ? "hold" : "accessibility")}
          />
        </ScrollViewContent>
      </ScrollView>,
    );
    const host = captured.last();
    const step = (phase: string) => probe.step(host, phase, 22, 22);
    expect(step("begin")).toBe(true);
    await waitFor(() => expect(events).toEqual([true, "hold"]));
    expect(step("recognized")).toBe(true);
    expect(step("pan")).toBe(false);
    expect(step("end")).toBe(true);
    expect(step("recognized")).toBe(true);
    expect(events).toEqual([true, "hold", false]);
  } finally {
    captured.restore();
  }
});

it("cancels the press and long-press timer when a scroll pan takes the touch or the host becomes busy", async () => {
  const captured = capturePressables();
  try {
    const events: (boolean | string)[] = [];
    const probe = new PressTrackerProbe();
    function example(busy: boolean, label: string) {
      return (
        <ScrollView key={label} layout={{ height: 120 }}>
          <ScrollViewContent layout={{ height: 240 }}>
            <PressableHost
              label={label}
              busy={busy}
              layout={{ width: 44, height: 44 }}
              longPressDuration={0.2}
              onPressedChange={(pressed) => events.push(pressed)}
              onPress={() => events.push("tap")}
              onLongPress={() => events.push("hold")}
            />
          </ScrollViewContent>
        </ScrollView>
      );
    }

    const mounted = await render(example(false, "Scroll action"));
    const step = (phase: string) => probe.step(captured.last(), phase, 22, 22);
    expect(step("begin")).toBe(true);
    expect(step("pan")).toBe(true);
    await waitFor(() => expect(step("tracking")).toBe(false));
    expect(step("end")).toBe(false);
    expect(step("recognized")).toBe(false);
    expect(events).toEqual([]);

    await mounted.rerender(example(false, "Held scroll action"));
    expect(step("begin")).toBe(true);
    await waitFor(() => expect(events).toEqual([true]));
    expect(step("pan")).toBe(true);
    await waitFor(() => expect(events).toEqual([true, false]));
    expect(step("end")).toBe(false);
    expect(step("recognized")).toBe(false);
    events.length = 0;

    await mounted.rerender(example(false, "Busy action"));
    expect(step("begin")).toBe(true);
    await waitFor(() => expect(events).toEqual([true]));
    await mounted.rerender(example(true, "Busy action"));
    expect(events).toEqual([true, false]);
    await mounted.rerender(example(true, "Busy action"));
    await new Promise<void>((resolve) => setTimeout(() => resolve(), 220));
    expect(step("end")).toBe(false);
    expect(step("recognized")).toBe(false);
    expect(events).toEqual([true, false]);

    await mounted.rerender(example(false, "Busy action"));
    expect(step("begin")).toBe(true);
    expect(step("end")).toBe(true);
    await waitFor(() => expect(events).toEqual([true, false, true, "tap", false]));
    await mounted.unmount();
  } finally {
    captured.restore();
  }
});

it("keeps a quick tap inside scrolling content pressed long enough to be drawn", async () => {
  const captured = capturePressables();
  try {
    const events: { event: boolean | string; at: number }[] = [];
    const record = (event: boolean | string) => events.push({ event, at: performance.now() });
    const probe = new PressTrackerProbe();
    await render(
      <ScrollView layout={{ height: 120 }}>
        <ScrollViewContent layout={{ height: 240 }}>
          <PressableHost
            label="Quick"
            layout={{ width: 44, height: 44 }}
            onPressedChange={record}
            onPress={() => record("tap")}
          />
        </ScrollViewContent>
      </ScrollView>,
    );
    const host = captured.last();
    // Lands and lifts before the scroll delay reveals the press.
    expect(probe.step(host, "begin", 22, 22)).toBe(true);
    expect(probe.step(host, "end", 22, 22)).toBe(true);
    expect(events.map((entry) => entry.event)).toEqual([true]);
    await waitFor(() => expect(events.map((entry) => entry.event)).toEqual([true, "tap", false]));
    const pressed = events[0]!.at;
    const released = events[2]!.at;
    expect(released - pressed).toBeGreaterThan(80);

    // A second touch during the hold ends the held press and shows its own.
    events.length = 0;
    expect(probe.step(host, "begin", 22, 22)).toBe(true);
    expect(probe.step(host, "end", 22, 22)).toBe(true);
    await waitFor(() => expect(events.map((entry) => entry.event)).toEqual([true, "tap"]));
    expect(probe.step(host, "begin", 22, 22)).toBe(true);
    expect(events.map((entry) => entry.event)).toEqual([true, "tap", false]);
    expect(probe.step(host, "end", 22, 22)).toBe(true);
    await waitFor(() => expect(events.map((entry) => entry.event)).toEqual([true, "tap", false, true, "tap", false]));
  } finally {
    captured.restore();
  }
});
