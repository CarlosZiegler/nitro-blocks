import { useLayoutEffect, useState } from "react";
import { registerView } from "nitro-ui-renderer";
import { NativeSlider } from "../../../packages/nitro-blocks/src/native/selection/NativeSlider.nitro";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import type { ActionSource } from "nitro-blocks/core";
import { Slider, sliderPrimitive } from "nitro-blocks/slider";
import { createTestDriver } from "nitro-blocks/testing";

it("mounts a native Slider and commits only the owner's accepted adjustment", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = sliderPrimitive.createApi();
  const changes: [number, ActionSource][] = [];
  const commits: [number, ActionSource][] = [];

  function Example({
    accept,
    disabled,
    agentId,
  }: {
    accept: boolean;
    disabled?: boolean;
    agentId?: string;
  }) {
    const [value, setValue] = useState(20);
    return (
      <AgentProvider registry={registry} route="catalog">
        <Slider.Root
          label="Volume"
          min={0}
          max={80}
          step={5}
          value={value}
          disabled={disabled}
          api={api}
          agentId={agentId}
          onValueChange={(next, details) => {
            changes.push([next, details.source]);
            if (accept) setValue(next);
          }}
          onValueCommit={(next, details) => commits.push([next, details.source])}
        />
      </AgentProvider>
    );
  }

  const mounted = await render(<Example accept={false} />);
  const entry = agent.query({ role: "slider", name: "Volume" })[0];
  if (!entry) throw new Error("Missing mounted Slider");
  const steps = [{ ref: entry.ref, action: "increment" }];
  expect(entry.range).toEqual({ min: 0, max: 80, step: 5 });
  expect(await agent.act({ steps })).toEqual([{ status: "refused" }]);
  expect(agent.snapshot()[0]?.value).toBe(20);
  expect(commits).toEqual([]);

  await mounted.rerender(<Example accept />);
  expect(await agent.act({ steps })).toEqual([{ status: "accepted" }]);
  expect(agent.snapshot()[0]?.value).toBe(25);
  expect(changes).toEqual([
    [25, "agent"],
    [25, "agent"],
  ]);
  expect(commits).toEqual([[25, "agent"]]);

  expect(await agent.act({ steps: [{ ref: entry.ref, action: "setValue", args: 60 }] })).toEqual([
    { status: "accepted" },
  ]);
  expect(await agent.act({ steps: [{ ref: entry.ref, action: "decrement" }] })).toEqual([
    { status: "accepted" },
  ]);
  expect(agent.snapshot()[0]?.value).toBe(55);
  expect(commits).toEqual([
    [25, "agent"],
    [60, "agent"],
    [55, "agent"],
  ]);

  await mounted.rerender(<Example accept disabled />);
  expect(await agent.act({ steps })).toEqual([{ status: "disabled" }]);
  expect(api.current?.setValue(80)).toBe("disabled");
  await mounted.rerender(<Example accept agentId="replacement" />);
  expect(await agent.act({ steps })).toEqual([{ status: "stale-ref" }]);
  await mounted.unmount();
  expect(api.current).toBeUndefined();
  expect(await agent.act({ steps })).toEqual([{ status: "stale-ref" }]);
});

it("initializes the native value when a child mounts and remounts Track", async () => {
  const writes: [number, string][] = [];
  let setTrackVisible: ((visible: boolean) => void) | undefined;
  let committedVisibility = false;

  function DeferredTrack() {
    const [visible, setVisible] = useState(false);
    useLayoutEffect(() => {
      setTrackVisible = setVisible;
    }, []);
    useLayoutEffect(() => {
      committedVisibility = visible;
    }, [visible]);
    return visible ? <Slider.Track /> : null;
  }

  registerView("KitSlider", () => {
    const native = new NativeSlider();
    const setValue = native.setValue.bind(native);
    Object.defineProperty(native, "setValue", {
      value(position: number, description: string) {
        writes.push([position, description]);
        setValue(position, description);
      },
    });
    return native;
  });
  const mounted = await render(
    <Slider.Root label="Volume" value={40} max={80} formatValue={(value) => `${value} units`}>
      <DeferredTrack />
    </Slider.Root>,
  );

  try {
    expect(writes).toEqual([]);
    setTrackVisible?.(true);
    await waitFor(() => expect(writes).toEqual([[0.5, "40 units"]]));
    setTrackVisible?.(false);
    await waitFor(() => expect(committedVisibility).toBe(false));
    setTrackVisible?.(true);
    await waitFor(() =>
      expect(writes).toEqual([
        [0.5, "40 units"],
        [0.5, "40 units"],
      ]),
    );
  } finally {
    await mounted.unmount();
    registerView("KitSlider", () => new NativeSlider());
  }
});

it("mounts NativeSlider and commits once across duplicate stepped drag callbacks", async () => {
  const sliders: NativeSlider[] = [];
  const changes: number[] = [];
  const commits: [number, ActionSource][] = [];
  registerView("KitSlider", () => {
    const native = new NativeSlider();
    sliders.push(native);
    return native;
  });

  const mounted = await render(
    <Slider.Root
      label="Gain"
      min={0}
      max={100}
      step={10}
      defaultValue={50}
      onValueChange={(next) => changes.push(next)}
      onValueCommit={(next, details) => commits.push([next, details.source])}
    />,
  );
  try {
    const host = sliders[0];
    if (!host) throw new Error("Missing NativeSlider host");

    host.onStart?.();
    host.onChange?.(0.47, true);
    host.onChange?.(0.51, true);
    host.onChange?.(0.53, true);
    host.onChange?.(0.61, true);
    host.onStart?.();
    host.onChange?.(0.64, true);
    host.onEnd?.(true);
    await waitFor(() => expect(commits).toEqual([[60, "user"]]));
    expect(changes).toEqual([60]);

    host.onAdjust?.(true);
    await waitFor(() => expect(commits).toEqual([[60, "user"], [70, "user"]]));
  } finally {
    await mounted.unmount();
    registerView("KitSlider", () => new NativeSlider());
  }
});

it("commits back-to-back drags with their own final samples", async () => {
  const sliders = new Map<string, NativeSlider>();
  const controlledCommits: number[] = [];
  const uncontrolledCommits: number[] = [];
  registerView("KitSlider", ({ label }) => {
    const native = new NativeSlider();
    sliders.set(label, native);
    return native;
  });

  function Example() {
    const [value, setValue] = useState(20);
    return (
      <>
        <Slider.Root
          label="Controlled"
          value={value}
          onValueChange={setValue}
          onValueCommit={(next) => controlledCommits.push(next)}
        />
        <Slider.Root
          label="Uncontrolled"
          defaultValue={20}
          onValueCommit={(next) => uncontrolledCommits.push(next)}
        />
      </>
    );
  }

  const mounted = await render(<Example />);
  try {
    for (const label of ["Controlled", "Uncontrolled"]) {
      const host = sliders.get(label);
      if (!host) throw new Error(`Missing ${label} Slider`);
      for (const position of [0.4, 0.8]) {
        host.onStart?.();
        host.onChange?.(position, true);
        host.onEnd?.(true);
      }
    }
    expect(uncontrolledCommits).toEqual([40, 80]);
    await waitFor(() => expect(controlledCommits).toEqual([80]));
  } finally {
    await mounted.unmount();
    registerView("KitSlider", () => new NativeSlider());
  }
});
