/**
 * Properties of the reducers checked against independent brute-force versions. The golden test
 * (`chart-core.test.ts`) proves the C++ matches the TypeScript; these prove the TypeScript is right,
 * so a bug shared by both cannot hide.
 */
import { describe, expect, test } from "bun:test";
import { lttb, minMax, PATH_LINE, PATH_MOVE, samplePath } from "../src/charts";

function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Indexes from…to grouped by their anchored bucket, built by scanning rather than by bounds. */
function buckets(from: number, to: number, width: number): number[][] {
  const groups = new Map<number, number[]>();
  for (let index = from; index <= to; index++) {
    const key = Math.floor(index / width);
    const group = groups.get(key) ?? [];
    group.push(index);
    groups.set(key, group);
  }
  return [...groups.keys()].sort((a, b) => a - b).map((key) => groups.get(key)!);
}

/** Textbook LTTB over explicit bucket lists: first and last kept, one point per bucket between. */
function referenceLttb(values: readonly number[], from: number, to: number, width: number): number[] {
  if (to - from < 2 || !(width > 1)) return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const groups = buckets(from, to, width)
    .map((group) => group.filter((index) => index !== from && index !== to))
    .filter((group) => group.length > 0);
  const kept = [from];
  for (let g = 0; g < groups.length; g++) {
    const next = g + 1 < groups.length ? groups[g + 1]! : [to];
    const averageX = next.reduce((sum, index) => sum + index, 0) / next.length;
    const averageY = next.reduce((sum, index) => sum + values[index]!, 0) / next.length;
    const a = kept[kept.length - 1]!;
    let best = groups[g]![0]!;
    let bestArea = -1;
    for (const index of groups[g]!) {
      const area = Math.abs((a - averageX) * (values[index]! - values[a]!) - (a - index) * (averageY - values[a]!));
      if (area > bestArea) {
        bestArea = area;
        best = index;
      }
    }
    kept.push(best);
  }
  kept.push(to);
  return kept;
}

function walk(next: () => number, count: number) {
  let value = 0;
  return Array.from({ length: count }, () => (value += next() - 0.5));
}

describe("LTTB", () => {
  test("matches a textbook implementation over explicit buckets", () => {
    const next = random(41);
    for (let run = 0; run < 400; run++) {
      const count = 3 + Math.floor(next() * 400);
      const values = walk(next, count);
      const from = Math.floor(next() * count * 0.4);
      const to = Math.max(from, count - 1 - Math.floor(next() * count * 0.4));
      const width = 1 + next() * 25;
      expect({ run, kept: lttb(values, from, to, width) }).toEqual({ run, kept: referenceLttb(values, from, to, width) });
    }
  });

  test("keeps a spike anywhere, including the rest of the first bucket", () => {
    const next = random(42);
    for (let run = 0; run < 300; run++) {
      const count = 20 + Math.floor(next() * 300);
      const values = Array.from({ length: count }, () => next() * 0.1);
      const width = 2 + next() * 15;
      const from = Math.floor(next() * 10);
      // Bias the spike toward the first bucket, where it used to vanish.
      const firstEnd = Math.min(count - 2, Math.ceil((Math.floor(from / width) + 1) * width) - 1);
      const spike = run % 2 && firstEnd > from ? from + 1 + Math.floor(next() * (firstEnd - from)) : from + 1 + Math.floor(next() * (count - from - 2));
      values[spike] = 100;
      expect({ run, spike, kept: lttb(values, from, count - 1, width).includes(spike) }).toEqual({ run, spike, kept: true });
    }
    // The case from the review: width 10, a spike at 5.
    const flat = Array.from({ length: 40 }, () => 0);
    flat[5] = 9;
    expect(lttb(flat, 0, 39, 10)).toContain(5);
  });

  test("keeps one point per bucket, in order", () => {
    const next = random(43);
    for (let run = 0; run < 200; run++) {
      const count = 3 + Math.floor(next() * 500);
      const values = walk(next, count);
      const width = 1.5 + next() * 30;
      const kept = lttb(values, 0, count - 1, width);
      expect(kept[0]).toBe(0);
      expect(kept.at(-1)).toBe(count - 1);
      for (let i = 1; i < kept.length; i++) expect(kept[i]!).toBeGreaterThan(kept[i - 1]!);
      const interior = kept.slice(1, -1).map((index) => Math.floor(index / width));
      expect(new Set(interior).size).toBe(interior.length);
    }
  });
});

describe("min/max", () => {
  test("keeps every bucket's first lowest and first highest sample", () => {
    const next = random(44);
    for (let run = 0; run < 300; run++) {
      const count = 1 + Math.floor(next() * 600);
      const values = walk(next, count).map((value) => Math.round(value * 4) / 4);
      const from = Math.floor(next() * count * 0.3);
      const to = Math.max(from, count - 1 - Math.floor(next() * count * 0.3));
      const width = 1.2 + next() * 20;
      const kept = minMax(values, from, to, width);
      for (const group of buckets(from, to, width)) {
        let low = group[0]!;
        let high = group[0]!;
        for (const index of group) {
          if (values[index]! < values[low]!) low = index;
          if (values[index]! > values[high]!) high = index;
        }
        expect(kept).toContain(low);
        expect(kept).toContain(high);
      }
      expect(kept[0]).toBe(from);
      expect(kept.at(-1)).toBe(to);
    }
  });
});

/** The unit y of every point a path draws. */
function drawnYs(path: readonly number[]): number[] {
  const ys: number[] = [];
  for (let i = 0; i < path.length; ) {
    const command = path[i];
    if (command === PATH_MOVE || command === PATH_LINE) {
      ys.push(path[i + 2]!);
      i += 3;
    } else {
      ys.push(path[i + 6]!);
      i += 7;
    }
  }
  return ys;
}

describe("sample paths", () => {
  test("draw a spike at the start of a run after a gap, in any window position", () => {
    const count = 6000;
    const values = Array.from({ length: count }, (_, index) => Math.sin(index / 50));
    for (let index = 1000; index < 1010; index++) values[index] = Number.NaN;
    values[1011] = 40;
    const view = { min: -2, max: 42, pixels: 300 };
    const spikeY = 1 - (40 - view.min) / (view.max - view.min);
    for (const reduction of ["lttb", "minmax"] as const) {
      for (let shift = 0; shift < 40; shift += 3) {
        const path = samplePath(values, 0, { ...view, start: shift, span: count - 1 }, { reduction });
        const found = drawnYs(path).some((y) => Math.abs(y - spikeY) < 1e-9);
        expect({ reduction, shift, found }).toEqual({ reduction, shift, found: true });
      }
    }
  });
});
