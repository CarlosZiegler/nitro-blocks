import { Platform } from "nitro-ui-core";
import { ExampleSupport } from "app-examplesupport";
import { useState } from "react";
import { processColor, registerView } from "nitro-ui-renderer";
import { createTheme, ThemeProvider } from "nitro-blocks/theme";
import { NativeRangeSlider } from "../../../packages/nitro-blocks/src/native/selection/NativeRangeSlider.nitro";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import type { ActionSource } from "nitro-blocks/core";
import {
  RangeSlider,
  rangeSliderPrimitive,
  type RangeValue,
} from "nitro-blocks/range-slider";
import { createTestDriver } from "nitro-blocks/testing";

it("mounts NativeRangeSlider with histogram, open-ended 1400+ max, and commits once per drag", async () => {
  const hosts: NativeRangeSlider[] = [];
  const writes: [number, number, string, string][] = [];
  const changes: RangeValue[] = [];
  const commits: [RangeValue, ActionSource][] = [];

  registerView("KitRangeSlider", () => {
    const native = new NativeRangeSlider();
    const setValues = native.setValues.bind(native);
    Object.defineProperty(native, "setValues", {
      value(low: number, high: number, lowDesc: string, highDesc: string) {
        writes.push([low, high, lowDesc, highDesc]);
        setValues(low, high, lowDesc, highDesc);
      },
    });
    hosts.push(native);
    return native;
  });

  const mounted = await render(
    <RangeSlider.Root
      label="Price range"
      min={0}
      max={1400}
      step={100}
      minDistance={200}
      defaultValue={[200, 1400]}
      openEndedMax
      prefix="$"
      histogram={[4, 12, 24, 16, 8]}
      showFields
      updateOn="live"
      onValueChange={(next) => changes.push(next)}
      onValueCommit={(next, details) => commits.push([next, details.source])}
    />,
  );

  try {
    const host = hosts[0];
    if (!host) throw new Error("Missing NativeRangeSlider host");

    expect(writes[0]?.[2]).toBe("$200");
    expect(writes[0]?.[3]).toBe("$1400+");

    // Drag min thumb across duplicate stepped positions and attempt to cross high - minDistance.
    host.onStart?.("min");
    host.onChange?.(220 / 1400, 1, "min", true); // snaps back to 200 (duplicate)
    host.onChange?.(410 / 1400, 1, "min", true); // snaps to 400
    host.onChange?.(1350 / 1400, 1, "min", true); // clamped to 1400 - 200 = 1200
    host.onEnd?.(true);

    await waitFor(() => expect(commits).toEqual([[[1200, 1400], "user"]]));
    expect(changes).toEqual([
      [400, 1400],
      [1200, 1400],
    ]);

    // Adjustable accessibility decrement on max thumb moves 1400 -> 1300 (blocked by minDistance 200? 1200+200=1400!)
    host.onAdjust?.("min", false);
    await waitFor(() => expect(commits.at(-1)).toEqual([[1100, 1400], "user"]));
    host.onAdjust?.("max", false);
    await waitFor(() => expect(commits.at(-1)).toEqual([[1100, 1300], "user"]));
  } finally {
    await mounted.unmount();
    registerView("KitRangeSlider", () => new NativeRangeSlider());
  }
});

it("keeps one native host through a commit-mode tooltip drag and never writes the pre-drag tuple back", async () => {
  const hosts: NativeRangeSlider[] = [];
  const writes: { host: NativeRangeSlider; low: number; high: number; lowDesc: string; highDesc: string }[] = [];
  const changes: RangeValue[] = [];
  const commits: RangeValue[] = [];

  registerView("KitRangeSlider", () => {
    const native = new NativeRangeSlider();
    const setValues = native.setValues.bind(native);
    Object.defineProperty(native, "setValues", {
      value(low: number, high: number, lowDesc: string, highDesc: string) {
        writes.push({ host: native, low, high, lowDesc, highDesc });
        setValues(low, high, lowDesc, highDesc);
      },
    });
    hosts.push(native);
    return native;
  });

  function Example({ controlled }: { controlled: boolean }) {
    const [range, setRange] = useState<RangeValue>([20, 80]);
    return (
      <RangeSlider.Root
        label="Radius"
        min={0}
        max={100}
        step={10}
        minDistance={20}
        suffix=" km"
        showValueTooltip
        updateOn="commit"
        {...(controlled ? { value: range } : { defaultValue: [20, 80] as RangeValue })}
        onValueChange={(next) => {
          changes.push(next);
          setRange(next);
        }}
        onValueCommit={(next) => commits.push(next)}
      />
    );
  }

  for (const controlled of [false, true]) {
    hosts.length = 0;
    writes.length = 0;
    changes.length = 0;
    commits.length = 0;
    const mounted = await render(<Example controlled={controlled} />);
    try {
      const host = hosts[0];
      if (!host) throw new Error("Missing NativeRangeSlider host");
      expect(host.liveDrag).toBe(true);

      host.onStart?.("min");
      await waitFor(() => expect(writes.length).toBeGreaterThan(0));
      host.onChange?.(0.4, 0.8, "min", true);
      await waitFor(() => expect(writes.at(-1)?.lowDesc).toBe("40 km"));
      host.onChange?.(0.5, 0.8, "min", true);
      await waitFor(() => expect(writes.at(-1)?.lowDesc).toBe("50 km"));
      expect(changes).toEqual([]);
      // Native release order: the final tuple, then the end of the gesture.
      host.onChange?.(0.5, 0.8, "min", true);
      host.onEnd?.(true);
      await waitFor(() => expect(commits).toEqual([[50, 80]]));
      expect(changes).toEqual([[50, 80]]);

      // Mounting the tooltip on drag start must not replace the native host mid-gesture.
      expect(hosts).toHaveLength(1);
      expect(writes.every((write) => write.host === host)).toBe(true);
      const firstMove = writes.findIndex((write) => write.lowDesc === "40 km");
      expect(writes.slice(firstMove).some((write) => Math.abs(write.low - 0.2) < 1e-6)).toBe(false);
      expect(writes.at(-1)?.low).toBeCloseTo(0.5);
    } finally {
      await mounted.unmount();
    }
  }
  registerView("KitRangeSlider", () => new NativeRangeSlider());
});

it("keeps the thumb under the finger through a parent re-render in a commit drag without tooltip or live updates", async () => {
  const support = new ExampleSupport();
  const hosts: NativeRangeSlider[] = [];
  const writes: { low: number; high: number }[] = [];
  const changes: RangeValue[] = [];
  const commits: RangeValue[] = [];
  let renders = 0;
  let rerenderParent = () => {};
  let activeThumb: string | null = null;

  registerView("KitRangeSlider", () => {
    const native = new NativeRangeSlider();
    const setValues = native.setValues.bind(native);
    Object.defineProperty(native, "setValues", {
      value(low: number, high: number, lowDesc: string, highDesc: string) {
        writes.push({ low, high });
        setValues(low, high, lowDesc, highDesc);
      },
    });
    hosts.push(native);
    return native;
  });

  function Example({ controlled }: { controlled: boolean }) {
    const [range, setRange] = useState<RangeValue>([20, 80]);
    const [, setTick] = useState(0);
    rerenderParent = () => setTick((tick) => tick + 1);
    renders += 1;
    return (
      <RangeSlider.Root
        label="Drag range"
        min={0}
        max={100}
        step={10}
        minDistance={20}
        updateOn="commit"
        {...(controlled ? { value: range } : { defaultValue: [20, 80] as RangeValue })}
        styles={{
          thumb: ({ state }) => {
            activeThumb = state.activeThumb;
            return {};
          },
        }}
        onValueChange={(next) => {
          changes.push(next);
          setRange(next);
        }}
        onValueCommit={(next) => commits.push(next)}
      />
    );
  }

  /** Re-renders the parent (and so the slider) and waits for that render. */
  async function forceParentRender() {
    const before = renders;
    rerenderParent();
    await waitFor(() => expect(renders).toBe(before + 1));
  }

  // iOS labels each thumb's accessibility element; Android labels the Material slider.
  const label = Platform.OS === "ios" ? "Drag range, Minimum" : "Drag range, Minimum, Maximum";
  const thumbs = () => support.nativeRangeSliderValues(label);

  for (const scheme of ["light", "dark"] as const) {
    for (const controlled of [false, true]) {
      hosts.length = 0;
      writes.length = 0;
      changes.length = 0;
      commits.length = 0;
      const mounted = await render(
        <ThemeProvider scheme={scheme}>
          <Example controlled={controlled} />
        </ThemeProvider>,
      );
      try {
        const host = hosts[0];
        if (!host) throw new Error("Missing NativeRangeSlider host");
        // Neither the tooltip nor live updates consume mid-drag tuples, so the host reports none.
        expect(host.liveDrag).toBe(false);
        await waitFor(() => {
          const [low, high] = thumbs();
          expect(low).toBeCloseTo(0.2, 2);
          expect(high).toBeCloseTo(0.8, 2);
        });

        // The platform's own touch tracking moves the min thumb; only the drag start reaches JS
        // before release. Wait until JS has rendered it, then move the finger.
        expect(support.dispatchNativeTouch(label, "down", 0.2, 0.5)).toBe(true);
        support.dispatchNativeTouch(label, "move", 0.21, 0.5);
        await waitFor(() => expect(activeThumb).toBe("min"));
        writes.length = 0;
        for (let step = 1; step <= 10; step++) {
          support.dispatchNativeTouch(label, "move", 0.2 + (0.3 * step) / 10, 0.5);
        }
        await waitFor(() => expect(thumbs()[0]).toBeCloseTo(0.5, 2));
        await forceParentRender();
        await forceParentRender();
        // No write while the finger is down: JS only knows the pre-drag tuple.
        expect(writes).toEqual([]);
        expect(thumbs()[0]).toBeCloseTo(0.5, 2);
        expect(changes).toEqual([]);

        support.dispatchNativeTouch(label, "up", 0.5, 0.5);
        await waitFor(() => expect(commits).toEqual([[50, 80]]));
        await waitFor(() => expect(activeThumb).toBeNull());
        expect(changes).toEqual([[50, 80]]);
        await forceParentRender();
        expect(thumbs()[0]).toBeCloseTo(0.5, 2);
        expect(writes.some((write) => Math.abs(write.low - 0.2) < 1e-6)).toBe(false);
        expect(writes.at(-1)?.low).toBeCloseTo(0.5);
        expect(hosts).toHaveLength(1);
      } finally {
        await mounted.unmount();
      }
    }
  }
  registerView("KitRangeSlider", () => new NativeRangeSlider());
}, 20000);

it("drives controlled RangeSlider via controller and agent registry", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("filters");
  const agent = createTestDriver(registry);
  const api = rangeSliderPrimitive.createApi();
  const commits: [RangeValue, ActionSource][] = [];

  function Example({ accept, disabled }: { accept: boolean; disabled?: boolean }) {
    const [range, setRange] = useState<RangeValue>([200, 800]);
    return (
      <AgentProvider registry={registry} route="filters">
        <RangeSlider.Root
          label="Price"
          min={0}
          max={1400}
          step={100}
          minDistance={200}
          openEndedMax
          prefix="$"
          value={range}
          disabled={disabled}
          api={api}
          onValueChange={(next) => {
            if (accept) setRange(next);
          }}
          onValueCommit={(next, details) => commits.push([next, details.source])}
        />
      </AgentProvider>
    );
  }

  const mounted = await render(<Example accept={false} />);
  const entry = agent.query({ role: "slider", name: "Price" })[0];
  if (!entry) throw new Error("Missing mounted RangeSlider");

  expect(entry.value).toBe("200..800");
  expect(entry.range).toEqual({ min: 0, max: 1400, step: 100 });
  expect(
    await agent.act({ steps: [{ ref: entry.ref, action: "incrementMin" }] }),
  ).toEqual([{ status: "refused" }]);
  expect(commits).toEqual([]);

  await mounted.rerender(<Example accept />);
  expect(
    await agent.act({ steps: [{ ref: entry.ref, action: "setRange", args: [300, 1400] }] }),
  ).toEqual([{ status: "accepted" }]);
  await waitFor(() => expect(agent.snapshot()[0]?.text).toBe("$300 – $1400+"));
  expect(commits).toEqual([[[300, 1400], "agent"]]);

  expect(await agent.act({ steps: [{ ref: entry.ref, action: "decrementMax" }] })).toEqual([
    { status: "accepted" },
  ]);
  await waitFor(() => expect(agent.snapshot()[0]?.value).toBe("300..1300"));

  expect(await agent.act({ steps: [{ ref: entry.ref, action: "reset" }] })).toEqual([
    { status: "accepted" },
  ]);
  await waitFor(() => expect(agent.snapshot()[0]?.value).toBe("0..1400"));

  await mounted.rerender(<Example accept disabled />);
  expect(await agent.act({ steps: [{ ref: entry.ref, action: "incrementMin" }] })).toEqual([
    { status: "disabled" },
  ]);
  expect(api.current?.setRange([100, 500])).toBe("disabled");

  await mounted.unmount();
  expect(api.current).toBeUndefined();
});


if (Platform.OS === "android") {
  it("coalesces a fine-stepped native drag and discards a cancelled drag", async () => {
    const support = new ExampleSupport();
    const label = "Fine range, Minimum, Maximum";
    const changes: RangeValue[] = [];
    const commits: RangeValue[] = [];
    const mounted = await render(
      <RangeSlider.Root
        label="Fine range"
        min={0}
        max={100}
        step={0.01}
        defaultValue={[20, 80]}
        onValueChange={(value) => changes.push(value)}
        onValueCommit={(value) => commits.push(value)}
      />,
    );
    try {
      await waitFor(() => expect(support.dispatchNativeTouch(label, "down", 0.21, 0.5)).toBe(true));
      for (let sample = 22; sample < 50; sample++) {
        support.dispatchNativeTouch(label, "move", sample / 100, 0.5);
      }
      expect(changes).toEqual([]);
      expect(commits).toEqual([]);
      support.dispatchNativeTouch(label, "up", 0.5, 0.5);
      await waitFor(() => expect(commits).toHaveLength(1));
      expect(changes).toEqual(commits);
      expect(commits[0]?.[0]).toBeGreaterThan(40);
      expect(commits[0]?.[1]).toBe(80);

      support.dispatchNativeTouch(label, "down", 0.5, 0.5);
      support.dispatchNativeTouch(label, "move", 0.6, 0.5);
      support.dispatchNativeTouch(label, "cancel", 0.6, 0.5);
      expect(changes).toHaveLength(1);
      expect(commits).toHaveLength(1);
    } finally {
      await mounted.unmount();
    }
  });
}

it("applies the range slider's track and thumb overrides from the theme", async () => {
  let host: NativeRangeSlider | undefined;
  registerView("KitRangeSlider", () => (host = new NativeRangeSlider()));
  const theme = createTheme({
    components: {
      rangeSlider: {
        parts: {
          track: { text: { color: "#075E37" } },
          thumb: { text: { color: "#ADE9CE" } },
        },
      },
    },
  });
  const mounted = await render(
    <ThemeProvider scheme="light" theme={theme}>
      <RangeSlider.Root label="Themed range" />
    </ThemeProvider>,
  );
  try {
    expect(host?.activeColor).toBe(processColor("#075E37"));
    expect(host?.thumbColor).toBe(processColor("#ADE9CE"));
  } finally {
    await mounted.unmount();
    registerView("KitRangeSlider", () => new NativeRangeSlider());
  }
});
