import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ScrollView, ScrollViewContent, Text, View } from "nitro-ui-renderer";
import { Platform } from "nitro-ui-core";
import { Button } from "nitro-blocks/button";
import { ChartBenchmark, ChartSamplesStore, type NativeChartView } from "nitro-blocks/chart-benchmark";
import { LineChart } from "nitro-blocks/line-chart";
import { LiveLine, useLiveStream } from "nitro-blocks/live-line";
import { textStyle, useTheme } from "nitro-blocks/theme";
import { BarChart } from "nitro-blocks/bar-chart";
import { RingChart } from "nitro-blocks/ring-chart";
import { formatCompact, formatCurrency } from "nitro-blocks/charts";
import { defineStrings, useStrings } from "../i18n";
import { launch } from "../launch";

const strings = defineStrings({
  en: {
    title: "Chart benchmarks",
    body: "Each run measures the native chart host in this build. Use a Release build: Debug numbers include the dev runtime. Simulator and emulator numbers are indicative.",
    runAll: "Run all",
    running: "Running {name}…",
    idle: "Idle",
    scrub10k: "Scrub, 10k points",
    live60: "Live, 60 Hz into a 10k window",
    morph1k: "Morph, 1k points",
    first100k: "First frame, 100k points",
    chart: "Benchmark chart",
    series: "Value",
    legend: "Legend toggle",
    gallery: "Gallery",
    revenue: "Revenue",
    costs: "Costs",
    profit: "Profit",
    spending: "Spending",
  },
});

export type ScenarioId = "scrub10k" | "live60" | "morph1k" | "first100k" | "legend" | "gallery";
const scenarioIds: readonly ScenarioId[] = ["scrub10k", "live60", "morph1k", "first100k"];
/** Scenarios for recordings, run only by name. */
const showcaseIds: readonly ScenarioId[] = ["legend", "gallery"];

const bench = new ChartBenchmark();
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A deterministic random walk, so every run draws the same data. */
export function walk(count: number, seed: number): number[] {
  let state = seed >>> 0;
  let value = 100;
  const out = new Array<number>(count);
  for (let index = 0; index < count; index++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    value += (state / 4294967296 - 0.5) * 4;
    out[index] = Math.round(value * 100) / 100;
  }
  return out;
}

const labels = (count: number) => Array.from({ length: count }, (_, index) => `#${index + 1}`);

type Report = (result: Record<string, unknown>) => void;

function ScrubScenario({ done }: { done: Report }) {
  const copy = useStrings(strings);
  const ref = useRef<NativeChartView | null>(null);
  const data = useMemo(() => ({ categories: labels(10_000), values: walk(10_000, 7) }), []);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await wait(1500);
      const host = ref.current;
      if (!host || !bench.startScrub(host, 5)) return done({ error: "no host" });
      let result = "";
      while (!cancelled && !result) {
        await wait(250);
        result = bench.scrubResult();
      }
      if (!cancelled) done(JSON.parse(result));
    })();
    return () => {
      cancelled = true;
    };
  }, [done]);
  return (
    <LineChart.Root
      label={copy.chart}
      categories={data.categories}
      series={[{ key: "value", label: copy.series, values: data.values }]}
      variant="area"
      hostRef={ref}
    />
  );
}

function LiveScenario({ done }: { done: Report }) {
  const copy = useStrings(strings);
  const initial = useMemo(() => walk(10_000, 11), []);
  // Pushes go straight to the native ring buffer, without a React render per value.
  const stream = useLiveStream(10_000, initial);
  const push = stream.push;
  useEffect(() => {
    let value = initial.at(-1) ?? 100;
    let state = 99;
    let pushes = 0;
    const timer = setInterval(() => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      value += (state / 4294967296 - 0.5) * 4;
      pushes++;
      push(value);
    }, 16);
    let cancelled = false;
    (async () => {
      await wait(800);
      bench.startFrames();
      const started = pushes;
      const begin = Date.now();
      await wait(8000);
      const frames = JSON.parse(bench.stopFrames());
      const seconds = (Date.now() - begin) / 1000;
      clearInterval(timer);
      if (!cancelled) done({ ...frames, pushesPerSecond: Math.round((pushes - started) / seconds) });
    })();
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [done, initial, push]);
  return <LiveLine.Root label={copy.chart} stream={stream} interval={0.016} />;
}

function MorphScenario({ done }: { done: Report }) {
  const copy = useStrings(strings);
  const categories = useMemo(() => labels(1000), []);
  const sets = useMemo(() => [walk(1000, 3), walk(1000, 5)], []);
  const [which, setWhich] = useState(0);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await wait(1500);
      bench.startFrames();
      for (let step = 0; step < 10 && !cancelled; step++) {
        setWhich((current) => 1 - current);
        await wait(600);
      }
      const frames = JSON.parse(bench.stopFrames());
      if (!cancelled) done(frames);
    })();
    return () => {
      cancelled = true;
    };
  }, [done]);
  return (
    <LineChart.Root
      label={copy.chart}
      categories={categories}
      series={[{ key: "value", label: copy.series, values: sets[which]! }]}
      variant="area"
    />
  );
}

function FirstFrameScenario({ done }: { done: Report }) {
  const copy = useStrings(strings);
  const ref = useRef<NativeChartView | null>(null);
  const data = useMemo(() => ({ categories: labels(100_000), values: walk(100_000, 13) }), []);
  const [shown, setShown] = useState(false);
  const before = useRef(0);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await wait(500);
      before.current = bench.memoryMB();
      bench.markStart();
      setShown(true);
      let ms = -1;
      for (let attempt = 0; attempt < 300 && ms < 0 && !cancelled; attempt++) {
        await wait(100);
        const host = ref.current;
        ms = host ? bench.drawMs(host) : -1;
      }
      await wait(1500);
      if (!cancelled) done({ firstFrameMs: ms, memoryBeforeMB: before.current, memoryAfterMB: bench.memoryMB() });
    })();
    return () => {
      cancelled = true;
    };
  }, [done]);
  if (!shown) return null;
  return (
    <LineChart.Root
      label={copy.chart}
      categories={data.categories}
      series={[{ key: "value", label: copy.series, values: data.values }]}
      variant="area"
      hostRef={ref}
    />
  );
}

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Hides and shows series from the legend on a timer, for recordings. */
function LegendScenario({ done }: { done: Report }) {
  const copy = useStrings(strings);
  const [hidden, setHidden] = useState<string[]>([]);
  const series = useMemo(
    () => [
      { key: "revenue", label: copy.revenue, values: walk(12, 21).map((v) => v + 120) },
      { key: "costs", label: copy.costs, values: walk(12, 23).map((v) => v + 40) },
      { key: "profit", label: copy.profit, values: walk(12, 29).map((v) => v - 60) },
    ],
    [copy],
  );
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const steps = [["revenue"], ["revenue", "costs"], ["costs"], []];
      await wait(1500);
      for (const step of steps) {
        if (cancelled) return;
        setHidden(step);
        await wait(1400);
      }
      if (!cancelled) done({ ok: true });
    })();
    return () => {
      cancelled = true;
    };
  }, [done]);
  return (
    <LineChart.Root
      label={copy.legend}
      categories={months}
      series={series}
      variant="area"
      hiddenSeries={hidden}
      formatValue={(value) => formatCompact(value * 1000, { locale: "en-US" })}
    />
  );
}

/** The polished families side by side, for screenshots. */
function GalleryScenario({ done }: { done: Report }) {
  const copy = useStrings(strings);
  const [selected, setSelected] = useState<number | null>(null);
  useEffect(() => {
    const timers = [setTimeout(() => setSelected(7), 1600), setTimeout(() => done({ ok: true }), 6000)];
    return () => timers.forEach(clearTimeout);
  }, [done]);
  const dollars = (value: number) => formatCurrency(value * 1000, "USD", { locale: "en-US", compact: true });
  return (
    <View layout={{ gap: 24 }}>
      <LineChart.Root
        label={copy.revenue}
        categories={months}
        series={[
          { key: "revenue", label: copy.revenue, values: walk(12, 21).map((v) => v + 120) },
          { key: "costs", label: copy.costs, values: walk(12, 23).map((v) => v + 60) },
        ]}
        variant="area"
        selectedIndex={selected}
        onSelectionChange={setSelected}
        references={[{ value: 140, label: "Target" }]}
        formatValue={dollars}
        size="sm"
      />
      <BarChart.Root
        label={copy.spending}
        categories={months.slice(0, 6)}
        series={[
          { key: "a", label: copy.revenue, values: [42, 58, 37, 66, 61, 74] },
          { key: "b", label: copy.costs, values: [18, 22, 15, 28, 21, 31] },
        ]}
        formatValue={dollars}
        size="sm"
      />
      <RingChart.Root
        label={copy.spending}
        totalLabel="Total"
        data={[
          { key: "rent", label: "Rent", value: 1200 },
          { key: "food", label: "Food", value: 640 },
          { key: "travel", label: "Travel", value: 380 },
          { key: "other", label: "Other", value: 210 },
        ]}
        formatValue={(value) => formatCurrency(value, "USD", { locale: "en-US", fractionDigits: 0 })}
        size="sm"
      />
    </View>
  );
}

const scenes: Record<ScenarioId, (props: { done: Report }) => ReactNode> = {
  legend: LegendScenario,
  gallery: GalleryScenario,
  scrub10k: ScrubScenario,
  live60: LiveScenario,
  morph1k: MorphScenario,
  first100k: FirstFrameScenario,
};

/**
 * Runs the chart benchmarks one after another and lists the results. Launch with
 * `-exampleRoute chart-bench -exampleBench all` to run them at once; each result is also written to
 * the system log with the `ChartBench` tag.
 */
export function ChartBenchScreen() {
  const copy = useStrings(strings);
  const { tokens } = useTheme();
  const [queue, setQueue] = useState<ScenarioId[]>([]);
  const [results, setResults] = useState<Partial<Record<ScenarioId, Record<string, unknown>>>>({});
  const active = queue[0];
  const tag = launch.benchTag ?? "";

  useEffect(() => {
    const requested = launch.bench;
    if (!requested) return;
    const named = [...scenarioIds, ...showcaseIds];
    setQueue(requested === "all" ? [...scenarioIds] : named.filter((id) => requested.split(",").includes(id)));
  }, []);

  const done = useMemo(() => {
    if (!active) return undefined;
    return (result: Record<string, unknown>) => {
      // Chart sessions are unsynchronized: prove every call stayed on their thread.
      const crossThreadCalls = new ChartSamplesStore().crossThreadCalls;
      bench.log(JSON.stringify({ scenario: active, platform: Platform.OS, tag, result, crossThreadCalls }));
      setResults((current) => ({ ...current, [active]: result }));
      setQueue((current) => current.slice(1));
      if (queue.length === 1) bench.log(JSON.stringify({ finished: true, tag }));
    };
  }, [active, queue.length, tag]);

  const Scene = active ? scenes[active] : undefined;
  return (
    <ScrollView layout={{ flex: 1 }} style={{ background: tokens.colors.background }}>
      <ScrollViewContent layout={{ padding: 16, gap: 16 }}>
        <Text {...textStyle(tokens, "title2")}>{copy.title}</Text>
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>{copy.body}</Text>
        <Button.Root
          label={copy.runAll}
          disabled={Boolean(active)}
          onPress={() => {
            setResults({});
            setQueue([...scenarioIds]);
          }}
        />
        <Text {...textStyle(tokens, "footnote", tokens.colors.muted)}>
          {active ? copy.running.replace("{name}", copy[active]) : copy.idle}
        </Text>
        <View layout={{ minHeight: 230, gap: 16 }}>{Scene && done ? <Scene key={active} done={done} /> : null}</View>
        {scenarioIds.map((id) => (
          <View key={id} layout={{ gap: 4 }}>
            <Text {...textStyle(tokens, "headline")}>{copy[id]}</Text>
            <Text {...textStyle(tokens, "caption1", tokens.colors.muted)}>
              {results[id] ? JSON.stringify(results[id]) : "—"}
            </Text>
          </View>
        ))}
      </ScrollViewContent>
    </ScrollView>
  );
}
