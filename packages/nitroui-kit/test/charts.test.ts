import { describe, expect, test } from "bun:test";
import {
  formatCompact,
  formatCurrency,
  formatPercent,
  numberFormat,
  PATH_CUBIC,
  PATH_MOVE,
  bands,
  barExtent,
  barGeometry,
  clampSelection,
  createLiveBuffer,
  cubicAt,
  curvePath,
  formatChartNumber,
  lineGeometry,
  liveDomain,
  liveMomentum,
  livePositions,
  monotoneTangents,
  nearestIndex,
  niceDomain,
  normalizeStack,
  pathPointCount,
  pathsAreCompatible,
  pointPositions,
  pushLive,
  ringGeometry,
  ringPercents,
  segmentAt,
  stackValues,
  stepSelection,
  tickStep,
  ticks,
  unitY,
  valueAxis,
  BAR_FIELDS,
  DEFAULT_LIVE_CAPACITY,
  MAX_LIVE_CAPACITY,
  MAX_TICKS,
  ROUND_END,
  liveCapacity,
} from "../src/charts";

describe("scales and ticks", () => {
  test("tick steps are 1, 2 or 5 times a power of ten", () => {
    expect(tickStep(0, 10, 5)).toBe(2);
    expect(tickStep(0, 100, 4)).toBe(20);
    expect(tickStep(0, 1, 4)).toBe(0.2);
    expect(tickStep(0, 0.07, 3)).toBe(0.02);
    expect(tickStep(0, 0, 4)).toBe(0);
  });

  test("ticks are clean multiples inside the range", () => {
    expect(ticks(0, 1, 5)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
    expect(ticks(-3, 7, 5)).toEqual([-2, 0, 2, 4, 6]);
    expect(ticks(0.1, 0.3, 2)).toEqual([0.1, 0.2, 0.3]);
    expect(ticks(5, 5, 4)).toEqual([5]);
  });

  test("a nice domain widens to whole steps", () => {
    expect(niceDomain(3, 97, 4)).toEqual({ min: 0, max: 100 });
    expect(niceDomain(-12, 48, 4)).toEqual({ min: -20, max: 60 });
  });

  test("the value axis covers the data, includes zero on request and survives flat or empty data", () => {
    expect(valueAxis([12, 40, 33])).toEqual({ min: 10, max: 40, ticks: [10, 20, 30, 40] });
    expect(valueAxis([12, 40, 33], { includeZero: true })).toMatchObject({ min: 0, max: 40 });
    expect(valueAxis([null, undefined, Number.NaN])).toMatchObject({ min: 0, max: 1 });
    expect(valueAxis([5, 5, 5])).toMatchObject({ min: 4.4, max: 5.6 });
    expect(valueAxis([0, 0])).toMatchObject({ min: -1, max: 1 });
    expect(valueAxis([1, 2], { min: 0, max: 10 })).toEqual({ min: 0, max: 10, ticks: [0, 2, 4, 6, 8, 10] });
  });

  test("unit positions put the maximum at the top and spread points edge to edge", () => {
    expect(unitY(100, { min: 0, max: 100 })).toBe(0);
    expect(unitY(0, { min: 0, max: 100 })).toBe(1);
    expect(unitY(5, { min: 5, max: 5 })).toBe(0.5);
    expect(pointPositions(3)).toEqual([0, 0.5, 1]);
    expect(pointPositions(1)).toEqual([0.5]);
  });

  test("bands keep equal widths, gaps and outer padding", () => {
    const four = bands(4, 0.2, 0.1);
    expect(four).toHaveLength(4);
    const step = four[1]!.start - four[0]!.start;
    expect(four[0]!.width).toBeCloseTo(step * 0.8);
    expect(four[0]!.start).toBeCloseTo(step * 0.1);
    expect(four[3]!.start + four[3]!.width + step * 0.1).toBeCloseTo(1);
  });
});

describe("monotone curves", () => {
  test("tangents are zero at extrema and never overshoot", () => {
    const points = [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 0 },
      { x: 3, y: 0.5 },
    ];
    const tangents = monotoneTangents(points);
    expect(tangents[1]).toBe(0);
    expect(tangents[2]).toBe(0);
    // A rising series draws a rising curve: sample every segment.
    const rising = [0, 0.1, 0.8, 0.85, 1].map((y, x) => ({ x, y }));
    const path = curvePath(rising);
    let previous = -Infinity;
    for (let segment = 0; segment < 4; segment++) {
      const start = 3 + segment * 7;
      const y0 = segment === 0 ? path[2]! : path[start - 1]!;
      const [, , c1y, , c2y, , y1] = path.slice(start, start + 7);
      for (let t = 0; t <= 1; t += 0.1) {
        const y = cubicAt(y0, c1y!, c2y!, y1!, t);
        expect(y).toBeGreaterThanOrEqual(previous - 1e-9);
        previous = y;
      }
    }
  });

  test("paths encode moves and cubic segments, and gaps split runs", () => {
    const path = curvePath([
      { x: 0, y: 0 },
      { x: 0.5, y: 1 },
      { x: 1, y: Number.NaN },
      { x: 1.5, y: 0.5 },
      { x: 2, y: 0.25 },
    ]);
    expect(path[0]).toBe(PATH_MOVE);
    expect(path[3]).toBe(PATH_CUBIC);
    expect(path[10]).toBe(PATH_MOVE);
    expect(pathPointCount(path)).toBe(4);
  });

  test("a linear segment puts its control points on the thirds", () => {
    expect(curvePath([{ x: 0, y: 0 }, { x: 3, y: 3 }], "linear")).toEqual([PATH_MOVE, 0, 0, PATH_CUBIC, 1, 1, 2, 2, 3, 3]);
  });

  test("a step curve changes value halfway", () => {
    const path = curvePath([{ x: 0, y: 0 }, { x: 1, y: 1 }], "step");
    expect(pathPointCount(path)).toBe(4);
    expect(path.slice(-2)).toEqual([1, 1]);
    expect(path[8]).toBe(0.5);
  });

  test("paths with the same shape of commands can morph", () => {
    const a = curvePath([0, 1, 2].map((x) => ({ x, y: x })));
    const b = curvePath([0, 1, 2].map((x) => ({ x, y: 2 - x })));
    const c = curvePath([0, 1, 2, 3].map((x) => ({ x, y: x })));
    expect(pathsAreCompatible(a, b)).toBe(true);
    expect(pathsAreCompatible(a, c)).toBe(false);
  });

  test("line geometry flattens every series and marks gaps", () => {
    const geometry = lineGeometry(
      [
        { key: "a", label: "A", values: [0, 10, 5] },
        { key: "b", label: "B", values: [5, null, 10] },
      ],
      { min: 0, max: 10 },
    );
    expect(geometry.count).toBe(3);
    expect(geometry.pointX).toEqual([0, 0.5, 1]);
    expect(geometry.offsets).toHaveLength(3);
    expect(geometry.offsets.at(-1)).toBe(geometry.paths.length);
    expect(geometry.pointY.slice(0, 3)).toEqual([1, 0, 0.5]);
    expect(Number.isNaN(geometry.pointY[4])).toBe(true);
  });
});

describe("stacking and bars", () => {
  test("positive values pile up and negative values pile down", () => {
    const stacked = stackValues([
      [2, -1, 3],
      [1, -2, null],
    ]);
    expect(stacked.lower[1]).toEqual([2, -3, 3]);
    expect(stacked.upper[1]).toEqual([3, -1, 3]);
    expect(stacked.min).toBe(-3);
    expect(stacked.max).toBe(3);
  });

  test("a 100% stack divides by each index's total", () => {
    expect(normalizeStack([[1, 0], [3, 0]])).toEqual([[0.25, 0], [0.75, 0]]);
  });

  test("grouped bars share a band and grow from zero", () => {
    const series = [
      { key: "a", label: "A", values: [10, 20] },
      { key: "b", label: "B", values: [5, -5] },
    ];
    const axis = valueAxis(barExtent(series, "grouped"), { includeZero: true });
    const geometry = barGeometry(series, axis);
    expect(geometry.bars).toHaveLength(4 * BAR_FIELDS);
    expect(geometry.slots).toHaveLength(2);
    const zero = unitY(0, axis);
    for (let i = 0; i < 4; i++) expect(geometry.bars[i * BAR_FIELDS + 2]).toBeCloseTo(zero);
    // The first series' bar ends left of the second's in the same category.
    expect(geometry.bars[1]!).toBeLessThanOrEqual(geometry.bars[2 * BAR_FIELDS]!);
  });

  test("stacked bars round only the outermost segment", () => {
    const series = [
      { key: "a", label: "A", values: [10] },
      { key: "b", label: "B", values: [5] },
    ];
    const geometry = barGeometry(series, { min: 0, max: 15 }, { layout: "stacked" });
    expect(geometry.bars[6]).toBe(0);
    expect(geometry.bars[BAR_FIELDS + 6]).toBe(ROUND_END);
    expect(geometry.bars[BAR_FIELDS + 3]).toBeCloseTo(0);
  });

  test("horizontal bars grow to the right", () => {
    const geometry = barGeometry([{ key: "a", label: "A", values: [5] }], { min: 0, max: 10 }, { orientation: "horizontal" });
    expect(geometry.bars[2]).toBe(0);
    expect(geometry.bars[3]).toBe(0.5);
  });
});

describe("rings", () => {
  test("segments split the sweep and a total leaves the rest empty", () => {
    expect(ringGeometry([1, 1, 2])).toEqual([0, 0.25, 0.25, 0.5, 0.5, 1]);
    expect(ringGeometry([1, 1], 4)).toEqual([0, 0.25, 0.25, 0.5]);
    expect(ringGeometry([-1, null, 0])).toEqual([0, 0, 0, 0, 0, 0]);
  });

  test("percents add up to 100", () => {
    expect(ringPercents([1, 1, 1])).toEqual([34, 33, 33]);
    expect(ringPercents([0, 0])).toEqual([0, 0]);
  });

  test("a segment is found by its angle and gaps find none", () => {
    const segments = [0, 0.4, 0.45, 1];
    expect(segmentAt(segments, 0.2)).toBe(0);
    expect(segmentAt(segments, 0.42)).toBe(-1);
    expect(segmentAt(segments, 0.9)).toBe(1);
  });
});

describe("live buffer", () => {
  test("the buffer keeps the newest values and reports the shift", () => {
    let buffer = createLiveBuffer(3, [1, 2]);
    const first = pushLive(buffer, 3);
    expect(first.buffer.values).toEqual([1, 2, 3]);
    expect(first.shift).toBe(1);
    buffer = first.buffer;
    const second = pushLive(buffer, 4, Number.NaN, 5);
    expect(second.buffer.values).toEqual([3, 4, 5]);
    expect(second.shift).toBe(2);
    expect(second.buffer.total).toBe(5);
    expect(pushLive(buffer).shift).toBe(0);
  });

  test("positions end at the right edge", () => {
    expect(livePositions(2, 5)).toEqual([0.75, 1]);
    expect(livePositions(5, 5)).toEqual([0, 0.25, 0.5, 0.75, 1]);
  });

  test("the domain grows at once and shrinks only when the data uses much less of it", () => {
    const wide = liveDomain(undefined, [0, 100]);
    expect(wide.min).toBeLessThanOrEqual(0);
    expect(wide.max).toBeGreaterThanOrEqual(100);
    expect(liveDomain(wide, [10, 90])).toBe(wide);
    const narrow = liveDomain(wide, [50, 52]);
    expect(narrow.max - narrow.min).toBeLessThan(wide.max - wide.min);
    expect(liveDomain(wide, [0, 200]).max).toBeGreaterThanOrEqual(200);
  });

  test("momentum follows the last change", () => {
    expect(liveMomentum([1, 2])).toBe(1);
    expect(liveMomentum([2, 1])).toBe(-1);
    expect(liveMomentum([2])).toBe(0);
  });
});

describe("selection", () => {
  test("a finger snaps to the nearest point", () => {
    const xs = [0, 0.25, 0.5, 0.75, 1];
    expect(nearestIndex(xs, 0.1)).toBe(0);
    expect(nearestIndex(xs, 0.13)).toBe(1);
    expect(nearestIndex(xs, 0.125)).toBe(0);
    expect(nearestIndex(xs, -1)).toBe(0);
    expect(nearestIndex(xs, 3)).toBe(4);
    expect(nearestIndex([], 0.5)).toBe(-1);
  });

  test("selection steps clamp and start from either end", () => {
    expect(stepSelection(-1, 1, 4)).toBe(0);
    expect(stepSelection(-1, -1, 4)).toBe(3);
    expect(stepSelection(3, 1, 4)).toBe(3);
    expect(stepSelection(0, 0, 0)).toBe(-1);
    expect(clampSelection(7, 4)).toBe(-1);
    expect(clampSelection(2, 4)).toBe(2);
    expect(clampSelection(1.5, 4)).toBe(-1);
  });
});

test("default numbers are locale-neutral", () => {
  expect(formatChartNumber(1234.5)).toBe("1234.5");
  expect(formatChartNumber(2)).toBe("2");
  expect(formatChartNumber(-0.001)).toBe("0");
  expect(formatChartNumber(-3.25)).toBe("−3.25");
});

describe("review fixes: bounded ticks, finite domains and live capacity", () => {
  test("ticks end for huge magnitudes, drop duplicate floats and stay bounded", () => {
    const huge = ticks(1e20, 1e20 + 16384, 4);
    expect(huge.length).toBeLessThanOrEqual(5);
    for (let i = 1; i < huge.length; i++) expect(huge[i]!).toBeGreaterThan(huge[i - 1]!);
    expect(ticks(-1e20 - 16384, -1e20, 4).length).toBeLessThanOrEqual(5);
    expect(ticks(0, 1e9, 1e12).length).toBeLessThanOrEqual(MAX_TICKS);
    expect(ticks(Number.MAX_VALUE / 2, Number.MAX_VALUE, 4).length).toBeLessThanOrEqual(5);
    expect(ticks(0.1, 0.1000001, 4)).toEqual([0.1, 0.10000002, 0.10000004, 0.10000006, 0.10000008, 0.1000001]);
    expect(ticks(Number.NaN, 1, 4)).toEqual([]);
    expect(ticks(0, Number.POSITIVE_INFINITY, 4)).toEqual([]);
  });

  test("non-finite domain options fall back to the data and the bounds stay ordered", () => {
    const fromData = valueAxis([3, 9]);
    expect(valueAxis([3, 9], { min: Number.NaN })).toEqual(fromData);
    expect(valueAxis([3, 9], { max: Number.POSITIVE_INFINITY })).toEqual(fromData);
    const reversed = valueAxis([3, 9], { min: 10, max: 2 });
    expect(reversed.max).toBeGreaterThan(reversed.min);
    expect(valueAxis([3, 9], { max: -5 }).max).toBe(-5);
    expect(valueAxis([3, 9], { max: -5 }).min).toBeLessThan(-5);
    const extreme = valueAxis([-Number.MAX_VALUE, Number.MAX_VALUE]);
    expect(Number.isFinite(extreme.min) && Number.isFinite(extreme.max)).toBe(true);
  });

  test("a live capacity is a finite whole number with a ceiling", () => {
    expect(liveCapacity(Number.NaN)).toBe(DEFAULT_LIVE_CAPACITY);
    expect(liveCapacity(Number.POSITIVE_INFINITY)).toBe(DEFAULT_LIVE_CAPACITY);
    expect(liveCapacity(1e9)).toBe(MAX_LIVE_CAPACITY);
    expect(liveCapacity(1.7)).toBe(2);
    let buffer = createLiveBuffer(Number.POSITIVE_INFINITY);
    for (let i = 0; i < 200; i++) buffer = pushLive(buffer, i).buffer;
    expect(buffer.values.length).toBe(DEFAULT_LIVE_CAPACITY);
  });

  test("ring shares use the same whole as the arcs", () => {
    expect(ringPercents([25], 100)).toEqual([25]);
    expect(ringPercents([1, 1], 4)).toEqual([25, 25]);
    expect(ringPercents([1, 1, 1])).toEqual([34, 33, 33]);
  });

  test("a count longer than the values leaves gaps instead of moving points", () => {
    const geometry = lineGeometry([{ key: "a", label: "A", values: [1, 2] }], { min: 0, max: 2 }, { count: 3 });
    expect(geometry.pointX).toEqual([0, 0.5, 1]);
    expect(Number.isNaN(geometry.pointY[2])).toBe(true);
    const bars = barGeometry([{ key: "a", label: "A", values: [1] }], { min: 0, max: 2 }, { count: 3, layout: "stacked" });
    expect(bars.slots).toHaveLength(3);
    expect(bars.bars.every(Number.isFinite)).toBe(true);
  });
});

describe("number formatting helpers", () => {
  test("format compact, currency and percent through Intl", () => {
    expect(formatCompact(12400, { locale: "en-US" })).toBe("12.4K");
    expect(formatCompact(-1_500_000, { locale: "en-US" })).toBe("-1.5M");
    expect(formatCurrency(1234.5, "EUR", { locale: "en-US" })).toBe("€1,234.50");
    expect(formatCurrency(1234.5, "USD", { locale: "en-US", compact: true })).toBe("$1.2K");
    expect(formatCurrency(1234.5, "EUR", { locale: "de-DE" })).toBe("1.234,50 €");
    expect(formatPercent(0.256, { locale: "en-US" })).toBe("26%");
    expect(numberFormat({ locale: "en-US", maximumFractionDigits: 1 })(Number.NaN)).toBe("");
  });
});

describe("compact numbers on engines without compact notation", () => {
  test("scale and append the suffix when Intl prints full numbers", () => {
    const original = Intl.NumberFormat;
    // Like Hermes: accepts `notation: "compact"` and ignores it.
    const Ignoring = function (locale?: string | string[], options: Intl.NumberFormatOptions = {}) {
      const { notation: _notation, ...rest } = options;
      return new original(locale, rest);
    } as unknown as typeof Intl.NumberFormat;
    Intl.NumberFormat = Ignoring;
    try {
      expect(formatCurrency(216.2, "USD", { locale: "en-GB", compact: true })).toBe("US$216.2");
      expect(formatCurrency(216200, "USD", { locale: "en-GB", compact: true })).toBe("US$216.2K");
      expect(formatCompact(-1_500_000, { locale: "en-GB" })).toBe("-1.5M");
    } finally {
      Intl.NumberFormat = original;
    }
  });
});
