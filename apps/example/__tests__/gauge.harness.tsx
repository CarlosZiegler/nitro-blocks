import { ExampleSupport } from "app-examplesupport";
import { Platform } from "nitro-ui-core";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { Gauge, gaugePrimitive } from "nitro-blocks/gauge";
import { createTestDriver } from "nitro-blocks/testing";
import { ThemeProvider } from "nitro-blocks/theme";

it("exposes a native gauge as a read-only percent and snaps when motion is reduced", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = gaugePrimitive.createApi();

  function example(value: number, reducedMotion: boolean) {
    return (
      <AgentProvider registry={registry} route="catalog">
        <ThemeProvider scheme="light" reducedMotion={reducedMotion}>
          <Gauge.Root label="Storage" value={value} intent="accent" size="md" api={api} />
        </ThemeProvider>
      </AgentProvider>
    );
  }

  const mounted = await render(example(64, false));
  const entry = agent.query({ role: "progressbar", name: "Storage" })[0];
  if (!entry) throw new Error("Missing mounted Gauge");
  expect(entry.value).toBe(64);
  expect(entry.text).toBe("64 percent");
  expect(entry.actions).toEqual([]);
  expect(api.current?.getState()).toMatchObject({ percent: 64, ratio: 0.64, intent: "accent" });

  expect(await agent.act({ steps: [{ ref: entry.ref, action: "press" }] })).toEqual([
    { status: "unavailable" },
  ]);

  await mounted.rerender(example(100, true));
  expect(api.current?.getState()).toMatchObject({ percent: 100, value: 100 });
  const done = agent.query({ role: "progressbar", name: "Storage" })[0];
  expect(done?.text).toBe("100 percent");

  await mounted.unmount();
  expect(api.current).toBeUndefined();
  expect(agent.snapshot()).toEqual([]);
});

it("keeps an in-flight native arc when recolored and cancels it under reduced motion", async () => {
  if (Platform.OS !== "ios") return;
  const support = new ExampleSupport();

  function example(value: number, intent: "accent" | "success", reducedMotion = false) {
    return (
      <ThemeProvider scheme="light" reducedMotion={reducedMotion}>
        <Gauge.Root label="Storage" value={value} intent={intent} />
      </ThemeProvider>
    );
  }

  function readArc(pauseAnimation = false) {
    const sample = support.sampleGaugeArc("Storage", pauseAnimation);
    if (!sample) throw new Error("Missing native Gauge arc");
    return sample;
  }

  const mounted = await render(example(64, "accent"));
  await waitFor(() => {
    const first = readArc();
    expect(first.target).toBeCloseTo(0.64, 6);
    expect(first.displayed).toBeCloseTo(0.64, 6);
    expect(first.animationStart).toBeUndefined();
  });

  await mounted.rerender(example(90, "accent"));
  const moving = await waitFor(() => {
    const arc = readArc(true);
    expect(arc.animationStart).toBeCloseTo(0.64, 6);
    expect(arc.target).toBeCloseTo(0.9, 6);
    expect(arc.displayed).toBeGreaterThan(0.64);
    expect(arc.displayed).toBeLessThan(0.9);
    return arc;
  }, { interval: 16 });

  await mounted.rerender(example(90, "success"));
  await waitFor(() => {
    const recolored = readArc();
    expect(recolored.strokeColor).not.toEqual(moving.strokeColor);
    expect(recolored.animationStart).toBe(moving.animationStart);
    expect(recolored.target).toBe(moving.target);
    expect(recolored.displayed).toBeGreaterThan(0.64);
    expect(recolored.displayed).toBeLessThan(0.9);
  });

  await mounted.rerender(example(90, "success", true));
  await waitFor(() => {
    const snapped = readArc();
    expect(snapped.animationStart).toBeUndefined();
    expect(snapped.displayed).toBeCloseTo(0.9, 6);
  });

  await mounted.unmount();
});

it("applies native arc targets even when successive values differ by less than 0.01", async () => {
  if (Platform.OS !== "ios") return;
  const support = new ExampleSupport();
  const example = (value: number) => (
    <ThemeProvider scheme="light" reducedMotion={false}>
      <Gauge.Root label="Storage" value={value} />
    </ThemeProvider>
  );

  const mounted = await render(example(64));
  for (const value of [64.005, 64.01, 64.015]) {
    await mounted.rerender(example(value));
    await waitFor(() => expect(support.sampleGaugeArc("Storage", false)?.target).toBeCloseTo(value / 100, 8));
  }
  await mounted.unmount();
});
