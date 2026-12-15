import { afterEach, describe, expect, test } from "bun:test";
import { createElement, type ReactNode } from "react";
import { compileForRenderTest, systemAccessibility } from "./compiled-renderer";

// Charts compiled the way the app compiles them (React Compiler), with in-memory native hosts.
const { components, render, flush, nativeHosts } = await compileForRenderTest<{
  ThemeProvider: typeof import("../src/theme").ThemeProvider;
  LineChart: typeof import("../src/components/line-chart").LineChart;
  BarChart: typeof import("../src/components/bar-chart").BarChart;
  RingChart: typeof import("../src/components/ring-chart").RingChart;
  Sparkline: typeof import("../src/components/sparkline").Sparkline;
  lineChartPrimitive: typeof import("../src/components/line-chart").lineChartPrimitive;
}>(`
  export { ThemeProvider } from "../src/theme";
  export { LineChart } from "../src/components/line-chart/line-chart";
  export { lineChartPrimitive } from "../src/components/line-chart/primitive";
  export { BarChart } from "../src/components/bar-chart/bar-chart";
  export { RingChart } from "../src/components/ring-chart/ring-chart";
  export { Sparkline } from "../src/components/sparkline/sparkline";
`);

const { ThemeProvider, LineChart, BarChart, RingChart, Sparkline, lineChartPrimitive } = components;
const categories = ["Jan", "Feb", "Mar"];
const series = [{ key: "a", label: "Visits", values: [1, 3, 2] }];

function themed(child: ReactNode, reducedMotion = false) {
  return createElement(ThemeProvider, { scheme: "light", reducedMotion }, child);
}

const chart = () => nativeHosts("KitChartView")[0]!;

afterEach(() => {
  render(null);
  systemAccessibility.setReduceMotion(false);
});

test("a controlled line chart hands its selection to the native host", () => {
  render(themed(createElement(LineChart.Root, { label: "Visits", categories, series, selectedIndex: 1 })));
  expect(chart().selectedIndex).toBe(1);
  expect(chart().pointLabels).toEqual(["Jan, 1", "Feb, 3", "Mar, 2"]);
  render(themed(createElement(LineChart.Root, { label: "Visits", categories, series, selectedIndex: 2 })));
  expect(chart().selectedIndex).toBe(2);
});

test("a finger, the controller and an agent report one selection with source and reason", () => {
  const events: unknown[] = [];
  const api = lineChartPrimitive.createApi();
  render(
    themed(
      createElement(LineChart.Root, {
        label: "Visits",
        categories,
        series,
        api,
        onSelectionChange: (index: number | null, details: unknown) => events.push([index, details]),
      }),
    ),
  );
  const onSelect = chart().onSelect as (index: number, x: number, phase: string) => void;
  flush(() => onSelect(2, 100, "begin"));
  expect(chart().selectedIndex).toBe(2);
  flush(() => onSelect(-1, 0, "end"));
  expect(chart().selectedIndex).toBe(-1);
  flush(() => api.current?.selectPoint(0));
  expect(chart().selectedIndex).toBe(0);
  expect(api.current?.selectPoint(9)).toBe("unavailable");
  expect(events).toEqual([
    [2, { source: "user", reason: "scrub" }],
    [null, { source: "user", reason: "release" }],
    [0, { source: "api", reason: "action" }],
  ]);
});

test("selection does not bump the revision, so no animation restarts", () => {
  render(themed(createElement(LineChart.Root, { label: "Visits", categories, series, selectedIndex: 0 })));
  const revision = chart().revision;
  render(themed(createElement(LineChart.Root, { label: "Visits", categories, series, selectedIndex: 1 })));
  expect(chart().revision).toBe(revision);
});

test("reduced motion reaches every chart host", () => {
  render(
    themed(
      [
        createElement(LineChart.Root, { key: "l", label: "Line", categories, series }),
        createElement(BarChart.Root, { key: "b", label: "Bars", categories, series }),
        createElement(RingChart.Root, { key: "r", label: "Ring", data: [{ key: "a", label: "A", value: 1 }] }),
        createElement(Sparkline.Root, { key: "s", label: "Spark", values: [1, 2] }),
      ],
      true,
    ),
  );
  const hosts = nativeHosts("KitChartView");
  expect(hosts.map((host) => host.mark)).toEqual(["line", "bar", "ring", "line"]);
  expect(hosts.every((host) => host.reducedMotion === true)).toBe(true);
});

test("charts that are not ready offer no interaction", () => {
  render(themed(createElement(LineChart.Root, { label: "Visits", categories: [], series: [], status: "loading", statusText: "Loading" })));
  expect(chart().interaction).toBe("none");
  expect(chart().summary).toBe("Loading");
});

describe("a controlled selection settles the native host", () => {
  const settle = () => chart().selectionRevision as number;
  const onSelect = () => chart().onSelect as (index: number, x: number, phase: string) => void;

  test("a refused touch re-sends the owner's value", () => {
    const events: unknown[] = [];
    // The owner hears every change but keeps index 1.
    render(
      themed(
        createElement(LineChart.Root, {
          label: "Visits",
          categories,
          series,
          selectedIndex: 1,
          onSelectionChange: (index: number | null) => events.push(index),
        }),
      ),
    );
    const before = settle();
    flush(() => onSelect()(2, 100, "tap"));
    expect(events).toEqual([2]);
    expect(chart().selectedIndex).toBe(1);
    expect(settle()).toBe(before + 1);
  });

  test("a touch on the value already selected still settles", () => {
    render(themed(createElement(LineChart.Root, { label: "Visits", categories, series, selectedIndex: 1 })));
    const before = settle();
    flush(() => onSelect()(1, 100, "move"));
    expect(settle()).toBe(before + 1);
  });

  test("the end of a scrub settles to the owner's value, and a later update still reaches the host", () => {
    const element = (selectedIndex: number | null) =>
      themed(createElement(BarChart.Root, { label: "Bars", categories, series, selectedIndex }));
    render(element(0));
    const before = settle();
    flush(() => onSelect()(2, 100, "begin"));
    flush(() => onSelect()(-1, 0, "end"));
    expect(chart().selectedIndex).toBe(0);
    expect(settle()).toBe(before + 2);
    // The owner decides later (an async update): the host follows.
    render(element(2));
    expect(chart().selectedIndex).toBe(2);
  });

  test("controller and agent changes do not settle, because the host did not move", () => {
    const api = lineChartPrimitive.createApi();
    render(themed(createElement(LineChart.Root, { label: "Visits", categories, series, selectedIndex: 0, api })));
    const before = settle();
    flush(() => api.current?.selectPoint(2));
    expect(settle()).toBe(before);
  });
});

// Both native hosts re-apply `selectedIndex` on every prop update and leave the finger's state
// before they report the end of a gesture, which the settle above relies on.
test("both native hosts re-apply the selection on every update and after a gesture", async () => {
  const swift = await Bun.file(new URL("../ios/chart/HybridNativeChartView.swift", import.meta.url)).text();
  const swiftCanvas = await Bun.file(new URL("../ios/chart/ChartCanvasView.swift", import.meta.url)).text();
  const kotlin = await Bun.file(
    new URL("../android/src/main/java/com/margelo/nitro/uikit/chart/HybridNativeChartView.kt", import.meta.url),
  ).text();
  const kotlinCanvas = await Bun.file(
    new URL("../android/src/main/java/com/margelo/nitro/uikit/chart/ChartCanvasView.kt", import.meta.url),
  ).text();
  expect(swift).toContain("var selectionRevision: Double");
  expect(swift).toMatch(/\n    view\.applySelection\(Int\(selectedIndex\)\)\n  \}\n\}/);
  expect(kotlin).toContain("override var selectionRevision: Double");
  expect(kotlin).toContain("canvas.applySelection(selectedIndex.toInt())");
  expect(swiftCanvas).toMatch(/tracker = nil\n\s+touching = false/);
  expect(kotlinCanvas).toMatch(/touching = false[\s\S]{0,200}emit\(-1, 0f, "end"\)/);
});
