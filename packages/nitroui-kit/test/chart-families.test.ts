import { describe, expect, test } from "bun:test";
import { BAR_FIELDS, pushLive } from "../src/charts";
import { gutterWidth, thinLabels, thinTicks } from "../src/charts/ui/model";
import { selectionReason } from "../src/charts/ui/selection";
import { buildBarModel } from "../src/components/bar-chart/primitive";
import { buildLineModel } from "../src/components/line-chart/primitive";
import { buildLiveModel, createLiveLineBuffer } from "../src/components/live-line/primitive";
import { buildRingModel } from "../src/components/ring-chart/primitive";
import { buildSparklineModel, resolveSparklineTone, sparklineRange } from "../src/components/sparkline/primitive";

const months = ["Jan", "Feb", "Mar", "Apr"];

describe("line chart model", () => {
  test("ready data gives paths, labels and spoken points", () => {
    const model = buildLineModel({
      categories: months,
      series: [{ key: "a", label: "Visits", values: [10, 20, null, 40] }],
      status: "ready",
      formatValue: (value) => `${value} v`,
      references: [{ value: 25 }],
      markers: [{ index: 3 }],
    });
    expect(model.count).toBe(4);
    expect(model.pathOffsets).toEqual([0, model.paths.length]);
    expect(model.pointLabels[0]).toBe("Jan, 10 v");
    expect(model.pointLabels[2]).toBe("Mar");
    expect(model.valueText(0, 2)).toBeUndefined();
    expect(model.lastIndex).toBe(3);
    expect(model.markers).toEqual([0, 3]);
    expect(model.references[0]).toBeGreaterThan(0);
    expect(model.ticks.every((tick) => tick.text.endsWith(" v"))).toBe(true);
    expect(Number.isNaN(model.values[2])).toBe(true);
  });

  test("several series name themselves in each point", () => {
    const model = buildLineModel({
      categories: ["Q1"],
      series: [
        { key: "a", label: "Revenue", values: [3] },
        { key: "b", label: "Costs", values: [2] },
      ],
      status: "ready",
    });
    expect(model.pointLabels[0]).toBe("Q1, Revenue 3, Costs 2");
  });

  test("loading draws a placeholder and offers nothing to select", () => {
    const loading = buildLineModel({ categories: [], series: [], status: "loading" });
    expect(loading.count).toBe(0);
    expect(loading.paths.length).toBeGreaterThan(0);
    const empty = buildLineModel({ categories: [], series: [], status: "empty" });
    expect(empty.paths).toEqual([]);
  });
});

describe("bar chart model", () => {
  const series = [
    { key: "a", label: "A", values: [4, 8] },
    { key: "b", label: "B", values: [2, 1] },
  ];

  test("grouped bars label each bar at its end", () => {
    const model = buildBarModel({ categories: ["x", "y"], series, status: "ready" });
    expect(model.bars.length).toBe(4 * BAR_FIELDS);
    expect(model.valueLabels).toHaveLength(4);
    expect(model.pointLabels[1]).toBe("y, A 8, B 1");
    expect(model.axis.min).toBe(0);
  });

  test("stacked bars label the totals", () => {
    const model = buildBarModel({ categories: ["x", "y"], series, status: "ready", layout: "stacked" });
    expect(model.valueLabels.map((label) => label.text)).toEqual(["6", "9"]);
  });

  test("horizontal bars put values along x", () => {
    const model = buildBarModel({ categories: ["x"], series: [series[0]!], status: "ready", orientation: "horizontal" });
    expect(model.valueLabels[0]!.x).toBeGreaterThan(0);
    expect(model.valueLabels[0]!.y).toBe(model.slots[0]!);
  });

  test("loading draws placeholder bars and nothing is selectable", () => {
    const model = buildBarModel({ categories: [], series: [], status: "loading" });
    expect(model.count).toBe(0);
    expect(model.bars.length).toBeGreaterThan(0);
    expect(model.valueLabels).toEqual([]);
  });
});

describe("ring, sparkline and live models", () => {
  test("ring labels carry the value and share", () => {
    const model = buildRingModel({
      data: [
        { key: "a", label: "Food", value: 3 },
        { key: "b", label: "Rent", value: 1 },
      ],
    });
    expect(model.labels).toEqual(["Food, 3, 75%", "Rent, 1, 25%"]);
    expect(model.sum).toBe(4);
    expect(model.segments).toEqual([0, 0.75, 0.75, 1]);
  });

  test("sparkline tone follows the first and last value", () => {
    expect(resolveSparklineTone("auto", [1, 3])).toBe("positive");
    expect(resolveSparklineTone("auto", [3, 1])).toBe("negative");
    expect(resolveSparklineTone("accent", [3, 1])).toBe("accent");
    expect(sparklineRange([null, 2, 5]).text).toBe("2 → 5");
    const line = buildSparklineModel([1, 2, 3], "line");
    expect(line.pathOffsets).toHaveLength(2);
    const bars = buildSparklineModel([1, 2, 3], "bar");
    expect(bars.bars.length).toBe(3 * BAR_FIELDS);
  });

  test("a live window keeps one point beyond the left edge", () => {
    let buffer = createLiveLineBuffer(4, [1, 2, 3, 4]);
    buffer = pushLive(buffer, 5).buffer;
    expect(buffer.values).toEqual([1, 2, 3, 4, 5]);
    const model = buildLiveModel(buffer, { min: 0, max: 10 });
    expect(model.pointX[0]).toBeLessThan(0);
    expect(model.pointX.at(-1)).toBe(1);
    expect(model.momentum).toBe(1);
    expect(model.latest).toBe(5);
  });
});

test("axis helpers thin labels and size the gutter", () => {
  expect(thinLabels(28, 6)[0]).toBe(0);
  expect(thinLabels(28, 6).at(-1)).toBe(27);
  expect(thinLabels(28, 6).length).toBeLessThanOrEqual(7);
  expect(thinTicks([1, 2, 3, 4, 5, 6, 7, 8], 4)).toEqual([1, 3, 5, 7]);
  expect(gutterWidth(["1k"])).toBe(28);
  expect(gutterWidth(["€100k"])).toBeGreaterThan(36);
  expect(gutterWidth(["a very long label indeed"])).toBe(72);
});

test("native phases map to selection reasons", () => {
  expect(selectionReason("begin")).toBe("scrub");
  expect(selectionReason("move")).toBe("scrub");
  expect(selectionReason("end")).toBe("release");
  expect(selectionReason("tap")).toBe("tap");
  expect(selectionReason("accessibility")).toBe("accessibility");
});

test("line and bar charts declare the cartesian frame's parts", async () => {
  const { cartesianParts } = await import("../src/charts/ui/model");
  const { lineChartPrimitive } = await import("../src/components/line-chart/primitive");
  const { barChartPrimitive } = await import("../src/components/bar-chart/primitive");
  expect([...lineChartPrimitive.parts]).toEqual([...cartesianParts]);
  expect([...barChartPrimitive.parts]).toEqual([...cartesianParts]);
});

describe("review fixes in the family models", () => {
  test("a line chart with more categories than values keeps one count for labels, points and selection", () => {
    const model = buildLineModel({
      categories: ["Jan", "Feb", "Mar"],
      series: [{ key: "a", label: "Visits", values: [1, 2] }],
      status: "ready",
    });
    expect(model.count).toBe(3);
    expect(model.positions).toEqual([0, 0.5, 1]);
    expect(model.pointLabels).toEqual(["Jan, 1", "Feb, 2", "Mar"]);
    expect(model.labelIndices).toEqual([0, 1, 2]);
  });

  test("a bar chart with more categories than values has a slot per category", () => {
    const model = buildBarModel({ categories: ["a", "b", "c"], series: [{ key: "s", label: "S", values: [4] }], status: "ready" });
    expect(model.count).toBe(3);
    expect(model.slots).toHaveLength(3);
    expect(model.bars.every(Number.isFinite)).toBe(true);
  });

  test("stacked bars label the positive and the negative total at their own ends", () => {
    const series = [
      { key: "a", label: "A", values: [10, -3] },
      { key: "b", label: "B", values: [-8, -2] },
    ];
    const model = buildBarModel({ categories: ["x", "y"], series, status: "ready", layout: "stacked" });
    const labels = model.valueLabels.map(({ key, text, side }) => ({ key, text, side }));
    expect(labels).toEqual([
      { key: "above-0", text: "10", side: 1 },
      { key: "below-0", text: "−8", side: -1 },
      { key: "below-1", text: "−5", side: -1 },
    ]);
    const zero = model.axis.max / (model.axis.max - model.axis.min);
    const below = model.valueLabels.find((label) => label.key === "below-1")!;
    expect(below.y).toBeGreaterThan(zero);
  });

  test("grouped negative bars put their label past the negative end", () => {
    const model = buildBarModel({ categories: ["x"], series: [{ key: "a", label: "A", values: [-4] }], status: "ready" });
    expect(model.valueLabels[0]!.side).toBe(-1);
  });

  test("a progress ring speaks the share of its total", () => {
    const model = buildRingModel({ data: [{ key: "a", label: "Saved", value: 25 }], total: 100 });
    expect(model.percents).toEqual([25]);
    expect(model.labels).toEqual(["Saved, 25, 25%"]);
  });

  test("a live line buffer with an unusable capacity stays bounded", () => {
    let buffer = createLiveLineBuffer(Number.NaN);
    for (let i = 0; i < 500; i++) buffer = pushLive(buffer, i).buffer;
    expect(buffer.values.length).toBe(61);
  });
});
