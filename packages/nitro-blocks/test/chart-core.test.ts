/**
 * Golden tests for the native chart core (`cpp/`): the TypeScript chart math in `src/charts` is the
 * reference, and the C++ the iOS and Android hosts link must give the same results for the same
 * inputs. The test compiles `test/cpp/golden.cpp` with the host's C++ compiler, feeds it fixed and
 * seeded random cases, and compares every number.
 */
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  curvePath,
  liveDomain,
  liveFrameFactor,
  livePulse,
  liveTrend,
  lttb,
  minMax,
  monotoneTangents,
  nearestIndex,
  niceDomain,
  sampleBins,
  samplePath,
  stackValues,
  ticks,
  tickStep,
  valueAxis,
  type Curve,
  type Domain,
  type Reduction,
} from "../src/charts";

const root = join(import.meta.dir, "..");
const compiler = ["clang++", "c++", "g++"].find((name) => spawnSync(name, ["--version"]).status === 0);

function build(): string | undefined {
  if (!compiler) return undefined;
  const directory = mkdtempSync(join(tmpdir(), "kit-chart-core-"));
  const binary = join(directory, "golden");
  const result = spawnSync(
    compiler,
    [
      "-std=c++20",
      "-pthread",
      "-O2",
      "-Wall",
      "-Wextra",
      "-Werror",
      "-Wno-unused-function",
      join(root, "test/cpp/golden.cpp"),
      join(root, "cpp/chart/ChartMath.cpp"),
      join(root, "cpp/chart/ChartSession.cpp"),
      join(root, "cpp/chart/ChartLive.cpp"),
      join(root, "cpp/KitChartCore.cpp"),
      "-o",
      binary,
    ],
    { encoding: "utf8" },
  );
  if (result.status !== 0) throw new Error(`The chart core did not compile:\n${result.stderr}`);
  process.on("exit", () => rmSync(directory, { recursive: true, force: true }));
  return binary;
}

const binary = build();

const text = (value: number) => (Number.isNaN(value) ? "nan" : value === Infinity ? "inf" : value === -Infinity ? "-inf" : String(value));
const line = (command: string, ...parts: (number | readonly number[])[]) =>
  [command, ...parts.flatMap((part) => (typeof part === "number" ? [part] : [...part])).map(text)].join(" ");

/** Runs commands through the C++ driver; one array of numbers per command. */
function run(commands: readonly string[]): number[][] {
  const result = spawnSync(binary!, { input: commands.join("\n") + "\n", encoding: "utf8", maxBuffer: 1 << 28 });
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout
    .trimEnd()
    .split("\n")
    .map((output) =>
      output
        .split(" ")
        .slice(1)
        .map((token) => (token === "nan" ? Number.NaN : Number(token))),
    );
}

function close(actual: readonly number[], expected: readonly number[], tolerance: number, label: string) {
  expect({ label, length: actual.length }).toEqual({ label, length: expected.length });
  for (let index = 0; index < expected.length; index++) {
    const a = actual[index]!;
    const e = expected[index]!;
    if (Number.isNaN(e)) {
      expect({ label, index, value: a }).toEqual({ label, index, value: Number.NaN });
      continue;
    }
    const scale = Math.max(1, Math.abs(e));
    if (!(Math.abs(a - e) <= tolerance * scale)) {
      throw new Error(`${label}: index ${index} is ${a}, expected ${e}`);
    }
  }
}

/** A seeded generator, so a failure reproduces. */
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function walk(next: () => number, count: number, gaps = 0) {
  let value = (next() - 0.5) * 200;
  return Array.from({ length: count }, () => {
    value += (next() - 0.5) * 10;
    return next() < gaps ? Number.NaN : value;
  });
}

const curves: Curve[] = ["monotone", "linear", "step"];
const reductions: Reduction[] = ["auto", "lttb", "minmax", "none"];

describe.skipIf(!binary)("chart core matches the TypeScript reference", () => {
  test("tick steps, ticks and nice domains", () => {
    const next = random(1);
    const cases: [number, number, number][] = [
      [0, 1, 4],
      [0, 0.3, 4],
      [-17.3, 42.9, 5],
      [1e-9, 3e-9, 4],
      [1e15, 1e15 + 7, 4],
      [-1e300, 1e300, 4],
      [5, 5, 4],
      [3, 1, 4],
    ];
    for (let index = 0; index < 200; index++) {
      const a = (next() - 0.5) * 10 ** Math.floor(next() * 12 - 4);
      const b = a + next() * 10 ** Math.floor(next() * 10 - 3);
      cases.push([a, b, 2 + Math.floor(next() * 8)]);
    }
    const out = run(cases.flatMap(([a, b, c]) => [line("tickStep", a, b, c), line("ticks", a, b, c), line("nice", a, b, c)]));
    cases.forEach(([a, b, c], index) => {
      close(out[index * 3]!, [tickStep(a, b, c)], 1e-12, `tickStep ${a} ${b} ${c}`);
      close(out[index * 3 + 1]!, ticks(a, b, c), 1e-12, `ticks ${a} ${b} ${c}`);
      const nice = niceDomain(a, b, c);
      close(out[index * 3 + 2]!, [nice.min, nice.max], 1e-12, `nice ${a} ${b} ${c}`);
    });
  });

  test("value domains with zero, nice rounding and fixed bounds", () => {
    const next = random(2);
    const cases: { values: number[]; includeZero: boolean; nice: boolean; min: number; max: number }[] = [
      { values: [], includeZero: false, nice: true, min: Number.NaN, max: Number.NaN },
      { values: [5, 5, 5], includeZero: false, nice: true, min: Number.NaN, max: Number.NaN },
      { values: [5, 5], includeZero: true, nice: true, min: Number.NaN, max: Number.NaN },
      { values: [-5, -5], includeZero: true, nice: true, min: Number.NaN, max: Number.NaN },
      { values: [0, 0], includeZero: false, nice: true, min: Number.NaN, max: Number.NaN },
      { values: [1, 2, Number.NaN, 9], includeZero: false, nice: false, min: 0, max: Number.NaN },
      { values: [1, 2], includeZero: false, nice: true, min: Number.NaN, max: -3 },
      { values: [1, 2], includeZero: false, nice: true, min: 10, max: 4 },
    ];
    for (let index = 0; index < 150; index++) {
      cases.push({
        values: walk(next, 1 + Math.floor(next() * 40), 0.1),
        includeZero: next() < 0.5,
        nice: next() < 0.8,
        min: next() < 0.15 ? Math.round((next() - 0.5) * 100) : Number.NaN,
        max: next() < 0.15 ? Math.round(next() * 200) : Number.NaN,
      });
    }
    const out = run(
      cases.map((entry) =>
        line("domain", entry.includeZero ? 1 : 0, entry.nice ? 1 : 0, 4, entry.min, entry.max, entry.values.length, entry.values),
      ),
    );
    cases.forEach((entry, index) => {
      const axis = valueAxis(entry.values, {
        includeZero: entry.includeZero,
        nice: entry.nice,
        tickCount: 4,
        min: Number.isNaN(entry.min) ? undefined : entry.min,
        max: Number.isNaN(entry.max) ? undefined : entry.max,
      });
      close(out[index]!, [axis.min, axis.max], 1e-12, `domain ${index}`);
    });
  });

  test("monotone tangents and curve path data", () => {
    const next = random(3);
    const cases: { xs: number[]; ys: number[]; curve: Curve }[] = [
      { xs: [0], ys: [0.5], curve: "monotone" },
      { xs: [0, 1], ys: [0.2, 0.8], curve: "monotone" },
      { xs: [0, 0, 1], ys: [0.2, 0.4, 0.8], curve: "monotone" },
    ];
    for (let index = 0; index < 120; index++) {
      const count = 2 + Math.floor(next() * 60);
      let x = 0;
      const xs = Array.from({ length: count }, () => (x += next() < 0.1 ? 0 : next()));
      cases.push({ xs, ys: xs.map(() => next()), curve: curves[index % 3]! });
    }
    const out = run(
      cases.flatMap((entry) => [
        line("monotone", entry.xs.length, entry.xs, entry.ys),
        line("curve", curves.indexOf(entry.curve), entry.xs.length, entry.xs, entry.ys),
      ]),
    );
    cases.forEach((entry, index) => {
      const points = entry.xs.map((x, i) => ({ x, y: entry.ys[i]! }));
      close(out[index * 2]!, monotoneTangents(points), 1e-12, `tangents ${index}`);
      // The core writes 32-bit floats: screen-sized output in the unit square.
      close(out[index * 2 + 1]!, curvePath(points, entry.curve), 2e-6, `curve ${index}`);
    });
  });

  test("stacking positive and negative values", () => {
    const next = random(4);
    const cases: number[][][] = [[[1, -2, Number.NaN], [3, 4, -1]]];
    for (let index = 0; index < 60; index++) {
      const count = 1 + Math.floor(next() * 12);
      const series = 1 + Math.floor(next() * 5);
      cases.push(Array.from({ length: series }, () => walk(next, count, 0.1).map((value) => Math.round(value))));
    }
    const out = run(cases.map((series) => line("stack", series.length, series[0]!.length, series.flat())));
    cases.forEach((series, index) => {
      const stacked = stackValues(series);
      close(out[index]!, [...stacked.lower.flat(), ...stacked.upper.flat(), stacked.min, stacked.max], 1e-12, `stack ${index}`);
    });
  });

  test("LTTB and min/max keep the same samples", () => {
    const next = random(5);
    const cases: { kind: "lttb" | "minmax"; width: number; from: number; to: number; values: number[] }[] = [];
    for (let index = 0; index < 160; index++) {
      const count = 3 + Math.floor(next() * 3000);
      const values = walk(next, count);
      const from = Math.floor(next() * count * 0.3);
      const to = count - 1 - Math.floor(next() * count * 0.3);
      cases.push({ kind: index % 2 ? "lttb" : "minmax", width: 1 + next() * 40, from, to: Math.max(from, to), values });
    }
    const out = run(cases.map((entry) => line(entry.kind, entry.width, entry.from, entry.to, entry.values.length, entry.values)));
    cases.forEach((entry, index) => {
      const reference = entry.kind === "lttb" ? lttb(entry.values, entry.from, entry.to, entry.width) : minMax(entry.values, entry.from, entry.to, entry.width);
      expect({ index, kept: out[index] }).toEqual({ index, kept: reference });
    });
  });

  test("screen-sized sample paths for every curve, reducer and window", () => {
    const next = random(6);
    const cases: { capacity: number; curve: Curve; reduction: Reduction; start: number; span: number; values: number[] }[] = [];
    for (let index = 0; index < 120; index++) {
      const count = 1 + Math.floor(next() * (index % 4 === 0 ? 20000 : 1500));
      const capacity = next() < 0.4 ? Math.max(2, Math.floor(count * (0.2 + next() * 0.6))) : 0;
      const kept = capacity ? Math.min(capacity, count) : count;
      const first = count - kept;
      const span = Math.max(1, kept * (0.3 + next() * 0.9));
      cases.push({
        capacity,
        curve: curves[index % 3]!,
        reduction: reductions[Math.floor(index / 3) % 4]!,
        start: first + (next() - 0.3) * kept * 0.5,
        span,
        values: walk(next, count, next() < 0.3 ? 0.02 : 0),
      });
    }
    const view = { min: -150, max: 150, pixels: 1179 };
    const out = run(
      cases.map((entry) =>
        line(
          "sample",
          entry.capacity,
          curves.indexOf(entry.curve),
          reductions.indexOf(entry.reduction),
          entry.start,
          entry.span,
          view.min,
          view.max,
          view.pixels,
          entry.values.length,
          entry.values,
        ),
      ),
    );
    cases.forEach((entry, index) => {
      const kept = entry.capacity ? entry.values.slice(-entry.capacity) : entry.values;
      const first = entry.values.length - kept.length;
      const reference = samplePath(kept, first, { ...view, start: entry.start, span: entry.span }, entry);
      close(out[index]!, reference, 2e-5, `sample ${index} (${entry.reduction}, ${entry.curve})`);
    });
  });

  test("static and live domains after a stream of samples", () => {
    const next = random(7);
    const cases: { live: boolean; capacity: number; includeZero: boolean; values: number[] }[] = [
      { live: true, capacity: 5, includeZero: false, values: [1, 1, 1] },
      { live: false, capacity: 0, includeZero: true, values: [3, 4, 5] },
    ];
    for (let index = 0; index < 40; index++) {
      const live = index % 2 === 0;
      cases.push({
        live,
        capacity: live ? 2 + Math.floor(next() * 80) : 0,
        includeZero: !live && next() < 0.5,
        values: walk(next, 1 + Math.floor(next() * 300)),
      });
    }
    const out = run(cases.map((entry) => line("session", entry.live ? 1 : 0, entry.capacity, entry.includeZero ? 1 : 0, entry.values.length, entry.values)));
    cases.forEach((entry, index) => {
      let domain: Domain;
      if (entry.live) {
        let previous: Domain | undefined;
        for (let end = 1; end <= entry.values.length; end++) {
          previous = liveDomain(previous, entry.values.slice(Math.max(0, end - entry.capacity), end));
        }
        domain = previous!;
      } else {
        domain = valueAxis(entry.values, { includeZero: entry.includeZero });
      }
      const tickValues = ticks(domain.min, domain.max, 4);
      const first = entry.capacity ? Math.max(0, entry.values.length - entry.capacity) : 0;
      close(out[index]!, [domain.min, domain.max, tickValues.length, ...tickValues, first, entry.values.length - 1], 1e-12, `session ${index}`);
    });
  });

  test("hit testing and accessibility bins", () => {
    const next = random(8);
    const nearest: { start: number; span: number; x: number; count: number }[] = [];
    for (let index = 0; index < 200; index++) {
      const count = 1 + Math.floor(next() * 5000);
      nearest.push({ start: (next() - 0.2) * count * 0.3, span: Math.max(1, count * next()), x: next() * 1.2 - 0.1, count });
    }
    const bins: { from: number; to: number; count: number; values: number[] }[] = [];
    for (let index = 0; index < 60; index++) {
      const values = walk(next, 1 + Math.floor(next() * 2000), 0.05);
      const from = Math.floor(next() * values.length * 0.5) - 3;
      bins.push({ from, to: from + Math.floor(next() * values.length * 1.2), count: 1 + Math.floor(next() * 40), values });
    }
    const out = run([
      ...nearest.map((entry) => line("nearest", entry.start, entry.span, entry.x, entry.count, Array.from({ length: entry.count }, () => 1))),
      ...bins.map((entry) => line("bins", entry.from, entry.to, entry.count, entry.values.length, entry.values)),
    ]);
    nearest.forEach((entry, index) => {
      const positions = Array.from({ length: entry.count }, (_, i) => (i - entry.start) / entry.span);
      expect({ index, nearest: out[index]![0] }).toEqual({ index, nearest: nearestIndex(positions, entry.x) });
    });
    bins.forEach((entry, index) => {
      const reference = sampleBins(entry.values, 0, entry.from, entry.to, entry.count);
      close(
        out[nearest.length + index]!,
        [reference.length, ...reference.flatMap((bin) => [bin.min, bin.max, bin.mean]), ...reference.map((bin) => bin.peak)],
        1e-12,
        `bins ${index}`,
      );
    });
  });
});

describe.skipIf(!binary)("chart core store capacity and extremes", () => {
  test("a store bounded at creation stays bounded and tracks the window's extremes", () => {
    const next = random(9);
    const cases: { capacity: number; values: number[] }[] = [];
    for (let index = 0; index < 30; index++) {
      cases.push({ capacity: 2 + Math.floor(next() * 60), values: walk(next, 50 + Math.floor(next() * 3000), 0.05) });
    }
    const out = run(cases.map((entry) => line("storefeed", entry.capacity, entry.values.length, entry.values)));
    cases.forEach((entry, index) => {
      const window = entry.values.slice(-entry.capacity);
      const finiteValues = window.filter(Number.isFinite);
      const domain = valueAxis(finiteValues.length ? [Math.min(...finiteValues), Math.max(...finiteValues)] : []);
      close(out[index]!, [entry.values.length - window.length, entry.values.length - 1, domain.min, domain.max], 1e-12, `storefeed ${index}`);
    });
  });
});

describe.skipIf(!binary)("live domains at the limits of a double", () => {
  test("stay finite and increasing, the same in C++ and TypeScript", () => {
    const cases = [
      [-1e308, 1e308],
      [1.7e308, 1.7e308],
      [-1.79e308, -1.79e308],
      [Number.MAX_VALUE, -Number.MAX_VALUE],
      [0, Number.MAX_VALUE],
      [5e-324, 1e-323],
    ];
    const out = run(cases.map((values) => line("session", 1, 10, 0, values.length, values)));
    cases.forEach((values, index) => {
      let previous: Domain | undefined;
      for (let end = 1; end <= values.length; end++) previous = liveDomain(previous, values.slice(0, end));
      const [min, max] = out[index]!;
      expect(Number.isFinite(min!) && Number.isFinite(max!) && max! > min!).toBe(true);
      expect(Number.isFinite(previous!.min) && Number.isFinite(previous!.max) && previous!.max > previous!.min).toBe(true);
      close([min!, max!], [previous!.min, previous!.max], 1e-12, `extreme ${index}`);
    });
  });
});

describe.skipIf(!binary)("chart core threading", () => {
  test("counts calls from a thread other than the session's", () => {
    expect(run(["threads"])[0]).toEqual([0, 1]);
  });
});

/** Events for the `live` driver: [kind, time, value]; kind 0 appends at a time, 1 steps the clock. */
type LiveEvent = [0 | 1 | 2, number, number];

function liveRun(events: LiveEvent[], { curve = 0, window = 10, smoothing = 0.08, exaggerate = 0, snap = 0, paused = 0, headX = 0.9 } = {}) {
  const [steps, withHead, distance, nonFinite, head, min, max] = run([
    line("live", curve, window, smoothing, exaggerate, snap, paused, headX, events.length, events.flat()),
  ])[0]!;
  return { steps: steps!, withHead: withHead!, distance: distance!, nonFinite: nonFinite!, head: head!, min: min!, max: max! };
}

/** A stream pushing `next()` every `every` seconds from `start` for `seconds`, stepped at `hz`. */
function liveStream(next: () => number, { start = 1_000, seconds = 6, every = 0.25, hz = 60, burst = 0, gapAt = -1, gap = 0 } = {}) {
  const events: LiveEvent[] = [];
  let pushAt = start;
  for (let frame = 0; frame <= seconds * hz; frame++) {
    const now = start + frame / hz;
    while (pushAt <= now) {
      const count = burst && Math.abs(pushAt - start - seconds / 2) < every / 2 ? burst : 1;
      for (let index = 0; index < count; index++) events.push([0, pushAt + (index * 0.05) / count, next()]);
      pushAt += gapAt >= 0 && Math.abs(pushAt - start - gapAt) < every / 2 ? gap : every;
    }
    events.push([1, now, 0]);
  }
  return events;
}

describe.skipIf(!binary)("live line core", () => {
  test("the head is the path's last vertex on every frame, for every curve and stream", () => {
    const next = random(11);
    let value = 50;
    const walk = () => (value += (next() - 0.5) * 8);
    const spike = () => (next() < 0.05 ? value + (next() < 0.5 ? -1 : 1) * 500 : walk());
    const cases = [
      { name: "every 0.25 s", events: liveStream(walk) },
      { name: "every 1 s", events: liveStream(walk, { every: 1 }) },
      { name: "spikes that grow the domain", events: liveStream(spike, { every: 0.1 }) },
      { name: "a 50 ms burst of 40 values", events: liveStream(walk, { every: 0.25, burst: 40 }) },
      { name: "a 3 s gap", events: liveStream(walk, { every: 0.25, gapAt: 2, gap: 3 }) },
      { name: "120 Hz", events: liveStream(walk, { hz: 120 }) },
    ];
    for (const entry of cases) {
      for (const curve of [0, 1, 2]) {
        const result = liveRun(entry.events, { curve });
        expect({ case: entry.name, curve, steps: result.steps > 0, head: result.withHead === result.steps - 1 || result.withHead === result.steps }).toEqual({
          case: entry.name,
          curve,
          steps: true,
          head: true,
        });
        expect({ case: entry.name, curve, distance: result.distance, nonFinite: result.nonFinite }).toEqual({ case: entry.name, curve, distance: 0, nonFinite: 0 });
      }
    }
  });

  test("samples stamped on arrival still end at the head", () => {
    const events: LiveEvent[] = [];
    for (let index = 0; index < 30; index++) events.push([2, 0, Math.sin(index) * 10], [1, Date.now() / 1000 + index / 60, 0]);
    const result = liveRun(events);
    expect(result.withHead).toBeGreaterThan(0);
    expect(result.distance).toBe(0);
  });

  test("extreme finite domains give finite geometry", () => {
    // -1e308…1e308 overflows `max - min`: the path must stay finite, still and live.
    const sample = run([line("sample", 0, 0, 3, 0, 3, -1e308, 1e308, 300, 4, [-1e308, 1e307, 5, 1e308])])[0]!;
    expect(sample.length).toBeGreaterThan(0);
    expect(sample.every(Number.isFinite)).toBe(true);
    const ys = sample.filter((_, index) => index % 7 === 2 || index % 7 === 6);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(-1e-6);
    expect(Math.max(...ys)).toBeLessThanOrEqual(1 + 1e-6);
    const events: LiveEvent[] = [
      [0, 1000, -1e308],
      [0, 1000.5, 1e308],
      [0, 1001, -1.7e308],
      [0, 1001.5, 1.79e308],
    ];
    for (let frame = 0; frame < 120; frame++) events.push([1, 1001.5 + frame / 60, 0]);
    for (const exaggerate of [0, 1]) {
      const result = liveRun(events, { exaggerate });
      expect({ exaggerate, nonFinite: result.nonFinite, distance: result.distance }).toEqual({ exaggerate, nonFinite: 0, distance: 0 });
      expect(Number.isFinite(result.min) && Number.isFinite(result.max) && result.max > result.min).toBe(true);
    }
    // The TypeScript reference agrees.
    const reference = samplePath([-1e308, 1e307, 5, 1e308], 0, { start: 0, span: 3, min: -1e308, max: 1e308, pixels: 300 }, { reduction: "none" });
    expect(reference.every(Number.isFinite)).toBe(true);
  });

  test("head smoothing is frame-rate independent and settles at about 0.73 per frame", () => {
    const [at60, ...ratios] = run([line("settle", 60, 0.5, 0, 50, 0.08)])[0]!;
    const [at120] = run([line("settle", 120, 0.5, 0, 50, 0.08)])[0]!;
    // Over a 2000-wide range a 50 move is small: the adaptive rate is near 0.28 per frame.
    for (const ratio of ratios) expect(ratio!).toBeCloseTo(0.725, 1);
    expect(Math.abs(at60! - at120!)).toBeLessThan(2000 * 1e-3);
    expect(at60!).toBeCloseTo(50, 0);
    // A jump across the whole range glides instead.
    const [jump] = run([line("settle", 60, 0.1, -1000, 1000, 0.08)])[0]!;
    expect(jump!).toBeLessThan(1000);
    expect(jump!).toBeGreaterThan(-1000);
  });

  test("reduced motion lands the head at once", () => {
    const events: LiveEvent[] = [[0, 1000, 0], [1, 1000, 0], [0, 1000.1, 80], [1, 1000.1, 0]];
    expect(liveRun(events, { snap: 1 }).head).toBe(80);
    expect(liveRun(events).head).toBeLessThan(80);
  });

  test("paused holds the head's time; samples after it wait", () => {
    const events: LiveEvent[] = [[0, 1000, 10], [1, 1000, 0]];
    for (let frame = 1; frame <= 60; frame++) {
      if (frame === 10) events.push([0, 1000 + frame / 60, 90]);
      events.push([1, 1000 + frame / 60, 0]);
    }
    expect(liveRun(events, { paused: 1 }).head).toBe(10);
    expect(liveRun(events).head).toBeGreaterThan(10);
  });

  test("morphs from loading, refits hidden series, and resumes from a stopped clock", () => {
    const [loading, revealing, tipDistance, revealed, settling, oldWindow, midWindow, visibleMax, pausedTime, newWindow, resumedTime, caughtUp] =
      run(["live-transitions"])[0]!;
    expect(loading).toBe(0);
    expect(revealing).toBeCloseTo(0.875, 6);
    expect(tipDistance).toBe(0);
    expect(revealed).toBe(1);
    expect(settling).toBe(0);
    expect(oldWindow).toBe(10);
    expect(midWindow).toBe(20);
    expect(visibleMax).toBeLessThan(10);
    expect(pausedTime).toBe(100);
    expect(newWindow).toBe(30);
    expect(resumedTime).toBeGreaterThan(100);
    expect(resumedTime).toBeLessThan(120);
    expect(caughtUp).toBe(124);
  });

  test("momentum, pulse and frame factors match the TypeScript reference", () => {
    const next = random(12);
    const series: number[][] = [[], [1, 2, 3], [1, 1, 1, 1, 1, 1], [0, 1, 2, 3, 4, 5, 6], [6, 5, 4, 3, 2, 1, 0], [-1e308, 1e308, 0, 5, 9, 1e308]];
    for (let index = 0; index < 120; index++) series.push(walk(next, 1 + Math.floor(next() * 40), 0.1));
    const times = Array.from({ length: 80 }, () => next() * 100 - 10);
    const factors = Array.from({ length: 40 }, () => [next(), next() * 0.08] as const);
    const out = run([
      ...series.map((values) => line("momentum", values.length, values)),
      ...times.map((time) => line("pulse", time)),
      ...factors.map(([rate, dt]) => line("factor", rate, dt)),
    ]);
    series.forEach((values, index) => expect({ index, trend: out[index]![0] }).toEqual({ index, trend: liveTrend(values) }));
    times.forEach((time, index) => close(out[series.length + index]!, [livePulse(time)], 1e-9, `pulse ${time}`));
    factors.forEach(([rate, dt], index) => close(out[series.length + times.length + index]!, [liveFrameFactor(rate, dt)], 1e-12, `factor ${rate} ${dt}`));
    // The ring: 9 → 21 px and 0.35 → 0 over 0.9 s of every 1.5 s.
    expect(livePulse(0)).toBe(0);
    expect(livePulse(0.45)).toBeCloseTo(0.5, 9);
    expect(livePulse(1.2)).toBe(-1);
    expect(livePulse(1.5)).toBe(0);
  });

  test("the scrub reads y on the drawn curve", () => {
    const xs = [0, 0.25, 0.5, 1];
    const ys = [0.2, 0.8, 0.4, 0.6];
    for (const curve of [0, 1, 2]) {
      const out = run(xs.map((x) => line("pathy", curve, xs.length, xs, ys, x)));
      out.forEach((value, index) => expect(value[0]!).toBeCloseTo(ys[index]!, 5));
    }
    const outside = run([line("pathy", 0, xs.length, xs, ys, 1.5)])[0]!;
    expect(Number.isNaN(outside[0]!)).toBe(true);
  });
});
