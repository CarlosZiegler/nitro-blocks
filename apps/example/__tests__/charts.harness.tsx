import { createRef } from "react";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { ChartBenchmark, ChartSamplesStore, type NativeChartView } from "nitro-blocks/chart-benchmark";
import { LineChart, type ChartSelectionDetails } from "nitro-blocks/line-chart";
import { LiveLine, createLiveStream } from "nitro-blocks/live-line";
import { createTestDriver } from "nitro-blocks/testing";
import { ThemeProvider } from "nitro-blocks/theme";

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function walk(count: number) {
  let value = 50;
  return Array.from({ length: count }, (_, index) => {
    value += Math.sin(index / 7) * 2;
    return Math.round(value * 100) / 100;
  });
}

it("draws a large line chart from native samples and scrubs it on the native side", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("charts");
  const agent = createTestDriver(registry);
  const host = createRef<NativeChartView>();
  const values = walk(5000);
  const categories = values.map((_, index) => `Day ${index + 1}`);
  const events: { index: number | null; details: ChartSelectionDetails }[] = [];
  const mounted = await render(
    <AgentProvider registry={registry} route="charts">
      <ThemeProvider scheme="light" reducedMotion>
        <LineChart.Root
          label="Large"
          agentId="large"
          categories={categories}
          series={[{ key: "v", label: "Value", values }]}
          hostRef={host}
          onSelectionChange={(index, details) => events.push({ index, details })}
        />
      </ThemeProvider>
    </AgentProvider>,
  );
  await waitFor(() => expect(host.current?.source).toBe("samples"));
  const view = host.current!;
  // The view reads the same core session the store filled.
  expect(view.sampleAt(0, 0)).toBe(values[0]!);
  expect(view.sampleAt(0, 4999)).toBe(values[4999]!);
  expect(Number.isNaN(view.sampleAt(0, 5000))).toBe(true);
  expect(view.accessibilityBins).toBe(24);
  // Assistive technology reads 24 ranges, not 5,000 points.
  const entry = agent.query({ name: "Large" })[0];
  expect(entry?.options?.length).toBe(24);

  const bench = new ChartBenchmark();
  await waitFor(() => expect(bench.startScrub(view, 0.6)).toBe(true));
  let result = "";
  await waitFor(() => {
    result = bench.scrubResult();
    expect(result).not.toBe("");
  });
  const stats = JSON.parse(result) as { moves: number; ok: boolean };
  expect(stats.ok).toBe(true);
  expect(stats.moves).toBeGreaterThan(10);
  await waitFor(() => expect(events.at(-1)?.details.reason).toBe("release"));
  const scrubs = events.filter((event) => event.details.reason === "scrub");
  expect(scrubs.length).toBeGreaterThan(0);
  // Moves are coalesced: at most about 30 a second reach JavaScript.
  expect(scrubs.length).toBeLessThan(stats.moves);
  for (const event of scrubs) {
    expect(event.index).toBeGreaterThanOrEqual(0);
    expect(event.index).toBeLessThan(5000);
  }
  expect(events.at(-1)?.index).toBeNull();
  await mounted.unmount();
});

it("keeps a small line chart on geometry", async () => {
  const host = createRef<NativeChartView>();
  const mounted = await render(
    <ThemeProvider scheme="light" reducedMotion>
      <LineChart.Root label="Small" categories={["a", "b", "c"]} series={[{ key: "v", label: "V", values: [1, 3, 2] }]} hostRef={host} />
    </ThemeProvider>,
  );
  await waitFor(() => expect(host.current?.source).toBe("geometry"));
  expect(host.current?.paths.length).toBeGreaterThan(0);
  await mounted.unmount();
});

it("streams live values into the native ring buffer without re-rendering", async () => {
  const host = createRef<NativeChartView>();
  const stream = createLiveStream({ capacity: 50, initial: walk(50) });
  let renders = 0;
  function Probe() {
    renders++;
    return null;
  }
  const mounted = await render(
    <ThemeProvider scheme="light" reducedMotion>
      <Probe />
      <LiveLine.Root label="Live" stream={stream} interval={0.05} hostRef={host} />
    </ThemeProvider>,
  );
  await waitFor(() => expect(host.current?.sampleAt(0, 49)).toBe(walk(50)[49]!));
  const before = renders;
  for (let index = 0; index < 120; index++) stream.push(1000 + index);
  const view = host.current!;
  // 50 + 120 samples pushed; the window keeps the newest capacity + 2.
  expect(view.sampleAt(0, 169)).toBe(1119);
  expect(view.sampleAt(0, 118)).toBe(1068);
  expect(Number.isNaN(view.sampleAt(0, 100))).toBe(true);
  expect(stream.snapshot().count).toBe(170);
  expect(renders).toBe(before);
  await waitFor(() => expect(view.badgeText).toBe("1119"));
  expect(stream.snapshot().latest).toBe(1119);
  expect(stream.snapshot().momentum).toBe(1);
  await mounted.unmount();
});

it("hides a series from its legend and refits the axis", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("charts");
  const agent = createTestDriver(registry);
  const host = createRef<NativeChartView>();
  const toggles: [string, boolean][] = [];
  const mounted = await render(
    <AgentProvider registry={registry} route="charts">
      <ThemeProvider scheme="light" reducedMotion>
        <LineChart.Root
          label="Two"
          agentId="two"
          categories={["a", "b", "c"]}
          series={[
            { key: "big", label: "Big", values: [100, 300, 200] },
            { key: "small", label: "Small", values: [1, 3, 2] },
          ]}
          hostRef={host}
          onSeriesToggle={(key, visible) => toggles.push([key, visible])}
        />
      </ThemeProvider>
    </AgentProvider>,
  );
  await waitFor(() => expect(host.current?.valueMax).toBeGreaterThanOrEqual(300));
  const press = async (name: string) => {
    const entry = agent.query({ name })[0];
    if (!entry) throw new Error(`Missing legend item ${name}`);
    return agent.act({ steps: [{ ref: entry.ref, action: "press" }] });
  };
  await press("Big");
  await waitFor(() => expect(toggles).toEqual([["big", false]]));
  await waitFor(() => expect(host.current?.valueMax).toBeLessThan(10));
  expect([...host.current!.seriesHidden]).toEqual([1, 0]);
  // The last visible series stays.
  await press("Small");
  await wait(100);
  expect(toggles).toEqual([["big", false]]);
  await press("Big");
  await waitFor(() => expect(toggles).toEqual([["big", false], ["big", true]]));
  await mounted.unmount();
});

it("bounds a stream fed before it mounts and keeps its spoken ranges current", async () => {
  // 20,000 values with no view: the store keeps only the window (capacity + 2).
  const stream = createLiveStream({ capacity: 100 });
  for (let index = 0; index < 20_000; index++) stream.push(index % 997);
  const host = createRef<NativeChartView>();
  const mounted = await render(
    <ThemeProvider scheme="light" reducedMotion>
      <LiveLine.Root label="Fed" stream={stream} interval={0.05} hostRef={host} formatValue={(value) => `${value} u`} />
    </ThemeProvider>,
  );
  await waitFor(() => expect(host.current?.sampleAt(0, 19_999)).toBe(19_999 % 997));
  const view = host.current!;
  expect(view.sampleAt(0, 19_898)).toBe(19_898 % 997);
  expect(Number.isNaN(view.sampleAt(0, 19_897))).toBe(true);
  expect(view.accessibilityBins).toBe(24);
  await waitFor(() => expect(view.pointLabels.length).toBe(24));
  const first = [...view.pointLabels];
  expect(first[0]).toContain(" u");
  // New values move the window; the labels follow within a second.
  for (let index = 0; index < 100; index++) stream.push(5000 + index);
  await waitFor(() => expect([...view.pointLabels]).not.toEqual(first), { timeout: 3000 });
  expect(view.pointLabels.at(-1)).toContain("5");
  await mounted.unmount();
});

type TipProbe = {
  frames: number;
  withHead: number;
  maxSeries: number;
  maxDistance: number;
  maxPulseDistance: number;
  pulseFrames: number;
  refreshRate: number;
  ok: boolean;
};

async function probeTips(
  bench: ChartBenchmark,
  view: NativeChartView,
  name: string,
  seconds: number,
) {
  await waitFor(() => expect(bench.startTipProbe(view, seconds)).toBe(true));
  let raw = "";
  await waitFor(
    () => {
      raw = bench.tipProbeResult();
      expect(raw).not.toBe("");
    },
    { timeout: (seconds + 5) * 1000 },
  );
  bench.log(`tip probe ${name}: ${raw}`);
  return { ...(JSON.parse(raw) as TipProbe), name, seconds };
}

function expectAlignedTips(result: TipProbe & { name: string; seconds: number }, series = 1, pulse = true) {
  // Both probes report physical pixels.
  expect(result.ok).toBe(true);
  expect(result.maxDistance).toBeLessThanOrEqual(0.5);
  expect(result.maxPulseDistance).toBeLessThanOrEqual(0.5);
  expect(result.frames).toBeGreaterThanOrEqual(Math.floor(0.9 * result.refreshRate * result.seconds));
  expect(result.withHead).toBeGreaterThanOrEqual(Math.floor(0.9 * result.frames));
  expect(result.maxSeries).toBe(series);
  if (pulse) expect(result.pulseFrames).toBeGreaterThan(0);
  else expect(result.pulseFrames).toBe(0);
}

it("keeps the live dot exactly on the line's end in every frame", async () => {
  const host = createRef<NativeChartView>();
  const stream = createLiveStream({ capacity: 600, initial: walk(40), interval: 0.25 });
  const mounted = await render(
    <ThemeProvider scheme="light" reducedMotion={false}>
      <LiveLine.Root
        label="Tip"
        stream={stream}
        window={10}
        momentum
        reference={{ value: 50, label: "Ref" }}
        hostRef={host}
      />
    </ThemeProvider>,
  );
  await waitFor(() => expect(host.current?.liveWindow).toBe(10));
  const view = host.current!;
  const bench = new ChartBenchmark();
  let tick = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  const next = () => 50 + Math.sin(++tick * 0.4) * 8 + Math.cos(tick) * 3;
  const feed = (every: number, value: () => number) => {
    clearInterval(timer);
    timer = setInterval(() => stream.pushAt(Date.now() / 1000, value()), every * 1000);
  };

  bench.startFrames();
  try {
    feed(0.25, next);
    const frequent = await probeTips(bench, view, "every 0.25 s", 6);
    feed(1, next);
    const sparse = await probeTips(bench, view, "every 1 s", 6);
    feed(0.25, () => next() + (tick % 4 === 1 ? 80 : 0));
    const spikes = await probeTips(bench, view, "spikes", 6);
    feed(1, () => {
      const now = Date.now() / 1000;
      stream.pushManyAt(
        Array.from({ length: 40 }, (_, index) => now - (39 - index) * 0.00125),
        Array.from({ length: 40 }, next),
      );
      return next();
    });
    const bursts = await probeTips(bench, view, "bursts", 6);
    clearInterval(timer);
    const gap = await probeTips(bench, view, "gap", 6);
    for (const result of [frequent, sparse, spikes, bursts, gap]) expectAlignedTips(result);
  } finally {
    clearInterval(timer);
    bench.log(`live frame pacing: ${bench.stopFrames()}`);
    await mounted.unmount();
  }
}, 60_000);

it("aligns every live series and refits to those still visible", async () => {
  const host = createRef<NativeChartView>();
  const stream = createLiveStream({
    capacity: 60,
    series: 2,
    initial: [500, 300, 800],
    interval: 0.5,
  });
  const now = Date.now() / 1000;
  stream.pushManyAt([now - 2, now - 1, now], [2, 1, 3], 1);
  const chart = (hiddenSeries: number[], reducedMotion: boolean) => (
    <ThemeProvider scheme="dark" reducedMotion={reducedMotion}>
      <LiveLine.Root
        label="Two live series"
        stream={stream}
        series={[{ label: "Large" }, { label: "Small" }]}
        hiddenSeries={hiddenSeries}
        window={10}
        hostRef={host}
      />
    </ThemeProvider>
  );
  const mounted = await render(chart([], false));
  const bench = new ChartBenchmark();
  try {
    await waitFor(() => expect(host.current?.valueMax).toBeGreaterThanOrEqual(800));
    expect(host.current?.sampleAt(1, 2)).toBe(3);
    const both = await probeTips(bench, host.current!, "two series", 3);
    await mounted.rerender(chart([0], true));
    await waitFor(() => expect(host.current?.valueMax).toBeLessThan(10));
    const visible = await probeTips(bench, host.current!, "hidden series and reduced motion", 2);
    expectAlignedTips(both, 2);
    expectAlignedTips(visible, 1, false);
  } finally {
    await mounted.unmount();
  }
}, 20_000);

it("switches the window, pauses and scrubs a live line natively", async () => {
  const host = createRef<NativeChartView>();
  const stream = createLiveStream({ capacity: 200, initial: walk(60), interval: 0.25 });
  const scrubs: ({ time: number; value: number } | null)[] = [];
  const windows: number[] = [];
  const registry = createAgentRegistry();
  registry.setForeground("controls");
  const agent = createTestDriver(registry);
  const mounted = await render(
    <AgentProvider registry={registry} route="controls">
      <ThemeProvider scheme="light" reducedMotion={false}>
        <LiveLine.Root
          label="Controls"
          windowsLabel="Time window"
          stream={stream}
          windows={[
            { label: "10 s", seconds: 10 },
            { label: "30 s", seconds: 30 },
          ]}
          defaultWindow={10}
          onWindowChange={(seconds) => windows.push(seconds)}
          onScrub={(point) => scrubs.push(point)}
          paused
          hostRef={host}
        />
      </ThemeProvider>
    </AgentProvider>,
  );
  await waitFor(() => expect(host.current?.livePaused).toBe(true));
  const view = host.current!;
  expect(view.liveWindow).toBe(10);
  expect(view.badge).toBe("accent");
  expect(view.interaction).toBe("scrub");
  const buttons = agent.query({ name: "Time window" })[0];
  if (!buttons) throw new Error("Missing mounted time window buttons");
  const result = await agent.act({ steps: [{ ref: buttons.ref, action: "select", args: "30" }] });
  expect(result).toEqual([{ status: "accepted" }]);
  await waitFor(() => expect(view.liveWindow).toBe(30));
  expect(windows).toEqual([30]);
  const bench = new ChartBenchmark();
  await waitFor(() => expect(bench.startScrub(view, 0.6)).toBe(true));
  await waitFor(() => expect(bench.scrubResult()).not.toBe(""));
  await waitFor(() => expect(scrubs.at(-1)).toBeNull());
  const points = scrubs.filter((point): point is { time: number; value: number } => point !== null);
  expect(points.length).toBeGreaterThan(0);
  for (const point of points) {
    expect(Number.isFinite(point.time) && Number.isFinite(point.value)).toBe(true);
    expect(point.time).toBeLessThanOrEqual(Date.now() / 1000 + 1);
  }
  expect(view.scrubLabel).toBe("");
  await mounted.unmount();
});

it("keeps every chart session call on its thread", () => {
  expect(new ChartSamplesStore().crossThreadCalls).toBe(0);
});
