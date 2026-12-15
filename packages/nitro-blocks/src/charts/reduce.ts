/**
 * Reduction of dense series to the resolution of the screen. The native chart core (`cpp/chart`)
 * runs the same rules on every data change and every live frame; these functions are its
 * reference, and the golden tests compare the two on the same inputs.
 *
 * Both reducers work on samples at whole indexes and keep a bucket grid anchored at index 0, so a
 * window that scrolls by whole samples keeps the same buckets and the line does not shimmer. A
 * missing value (not finite) splits the series into runs, and each run is reduced on its own.
 */
import { curvePath, PATH_MOVE, type Curve } from "./curve";

/** How a dense series is reduced: `auto` picks by density, `none` draws every sample. */
export type Reduction = "auto" | "lttb" | "minmax" | "none";

/** Indexes `from`…`to` (inclusive) split into runs of finite values. */
export function finiteRuns(values: ArrayLike<number>, from: number, to: number): [number, number][] {
  const runs: [number, number][] = [];
  let start = -1;
  for (let index = from; index <= to; index++) {
    const finite = Number.isFinite(values[index]);
    if (finite && start < 0) start = index;
    if (!finite && start >= 0) {
      runs.push([start, index - 1]);
      start = -1;
    }
  }
  if (start >= 0) runs.push([start, to]);
  return runs;
}

/** The anchored bucket of `index` for buckets `width` samples wide. */
export function bucketOf(index: number, width: number): number {
  return Math.floor(index / width);
}

/**
 * Largest-Triangle-Three-Buckets (Steinarsson, 2013) over `from`…`to`: the first and last samples,
 * and from every bucket the sample that spans the largest triangle with the sample kept before it
 * and the average of the next bucket. The bucket holding `from` counts with the samples after it. It keeps the silhouette of a smooth series.
 * Returns the kept indexes in order.
 */
export function lttb(values: ArrayLike<number>, from: number, to: number, width: number): number[] {
  if (to < from) return [];
  if (to - from < 2 || !(width > 1)) return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const kept = [from];
  let previous = from;
  // Start with the bucket that holds `from`: the samples after it in that bucket are candidates too.
  let bucket = bucketOf(from, width);
  const lastBucket = bucketOf(to, width);
  while (bucket <= lastBucket) {
    const start = Math.max(from + 1, Math.ceil(bucket * width));
    const end = Math.min(to - 1, Math.ceil((bucket + 1) * width) - 1);
    bucket++;
    if (start > end) continue;
    // The average of the next bucket; the last sample is a bucket of its own.
    const nextStart = end + 1;
    const nextEnd = Math.min(to - 1, Math.ceil((bucket + 1) * width) - 1);
    let averageX = 0;
    let averageY = 0;
    let n = 0;
    for (let index = nextStart; index <= nextEnd; index++) {
      averageX += index;
      averageY += values[index]!;
      n++;
    }
    if (n === 0) {
      averageX = to;
      averageY = values[to]!;
    } else {
      averageX /= n;
      averageY /= n;
    }
    const ax = previous;
    const ay = values[previous]!;
    let best = start;
    let bestArea = -1;
    for (let index = start; index <= end; index++) {
      const area = Math.abs((ax - averageX) * (values[index]! - ay) - (ax - index) * (averageY - ay));
      if (area > bestArea) {
        bestArea = area;
        best = index;
      }
    }
    kept.push(best);
    previous = best;
  }
  if (kept[kept.length - 1] !== to) kept.push(to);
  return kept;
}

/**
 * The lowest and highest sample of every bucket, in index order, plus the run's ends: every
 * extreme survives, which suits dense and financial series. Returns the kept indexes in order.
 */
export function minMax(values: ArrayLike<number>, from: number, to: number, width: number): number[] {
  if (to < from) return [];
  if (!(width > 1)) return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const kept = [from];
  let index = from;
  while (index <= to) {
    const bucket = bucketOf(index, width);
    const end = Math.min(to, Math.ceil((bucket + 1) * width) - 1);
    let low = index;
    let high = index;
    for (let at = index; at <= end; at++) {
      if (values[at]! < values[low]!) low = at;
      if (values[at]! > values[high]!) high = at;
    }
    const first = Math.min(low, high);
    const second = Math.max(low, high);
    if (first !== kept[kept.length - 1]) kept.push(first);
    if (second !== first) kept.push(second);
    index = Math.max(end + 1, index + 1);
  }
  if (kept[kept.length - 1] !== to) kept.push(to);
  return kept;
}

/** The reducer `auto` picks: every sample up to one per pixel, LTTB above. */
export function chooseReduction(reduction: Reduction, samples: number, pixels: number): Exclude<Reduction, "auto"> {
  if (reduction !== "auto") return reduction;
  return samples <= Math.max(pixels, 2) ? "none" : "lttb";
}

/** Bucket width in samples for `span` samples over `pixels`: two pixels per LTTB point, one per min/max pair. */
export function bucketWidth(reduction: "lttb" | "minmax", span: number, pixels: number): number {
  const buckets = reduction === "lttb" ? Math.max(Math.floor(pixels / 2), 16) : Math.max(Math.floor(pixels), 16);
  return Math.max(span / buckets, 1);
}

/** `values` read at absolute indexes: sample `i` is `values[i - first]`. */
function offsetView(values: ArrayLike<number>, first: number): ArrayLike<number> {
  if (first === 0) return values;
  return new Proxy(values as object, {
    get: (target, key) => {
      if (key === "length") return (target as ArrayLike<number>).length + first;
      if (typeof key === "string" && /^\d+$/.test(key)) return (target as ArrayLike<number>)[Number(key) - first];
      return undefined;
    },
  }) as ArrayLike<number>;
}

/** A straight segment in reduced path data: `PATH_LINE x y`. Dense output uses it instead of cubics. */
export const PATH_LINE = 2;

/**
 * What part of a sample series a chart shows: `start` is the sample index at the left edge, `span`
 * the samples across the width, `min` and `max` the value domain, `pixels` the plot width in
 * physical pixels.
 */
export type SampleView = {
  readonly start: number;
  readonly span: number;
  readonly min: number;
  readonly max: number;
  readonly pixels: number;
};

/**
 * Path data for the visible samples of a series, reduced to the screen: indexes are absolute, so
 * `values[i - first]` holds sample `i`. One sample past each edge is kept so the line leaves the
 * plot instead of stopping short. Smooth output uses `curve`; min/max output is straight segments.
 */
export function samplePath(
  values: ArrayLike<number>,
  first: number,
  view: SampleView,
  { curve = "monotone", reduction = "auto" }: { curve?: Curve; reduction?: Reduction } = {},
): number[] {
  const last = first + values.length - 1;
  if (values.length === 0 || !(view.span > 0)) return [];
  const from = Math.max(first, Math.floor(view.start) - 1);
  const to = Math.min(last, Math.ceil(view.start + view.span) + 1);
  if (to < from) return [];
  // Absolute indexes read through an offset view, so the reducers see sample `i` at `i`.
  const at = (index: number) => values[index - first]!;
  const proxy = offsetView(values, first);
  const kind = chooseReduction(reduction, to - from + 1, view.pixels);
  // Halves keep a domain near the limits of a double (such as -1e308…1e308) finite.
  const half = view.max / 2 - view.min / 2;
  const unitX = (index: number) => (index - view.start) / view.span;
  const unitY = (value: number) => (half > 0 && Number.isFinite(half) ? 1 - (value / 2 - view.min / 2) / half : 0.5);
  const out: number[] = [];
  for (const [a, b] of finiteRuns(proxy, from, to)) {
    const kept =
      kind === "none" ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : kind === "lttb" ? lttb(proxy, a, b, bucketWidth("lttb", view.span, view.pixels)) : minMax(proxy, a, b, bucketWidth("minmax", view.span, view.pixels));
    const points = kept.map((index) => ({ x: unitX(index), y: unitY(at(index)) }));
    if (kind === "minmax") {
      out.push(PATH_MOVE, points[0]!.x, points[0]!.y);
      for (let i = 1; i < points.length; i++) out.push(PATH_LINE, points[i]!.x, points[i]!.y);
    } else {
      for (const value of curvePath(points, curve)) out.push(value);
    }
  }
  return out;
}

export type SampleBin = {
  /** First and last sample index of the bin. */
  readonly from: number;
  readonly to: number;
  /** NaN when the bin holds no finite sample. */
  readonly min: number;
  readonly max: number;
  readonly mean: number;
  /** Index of the bin's largest sample: where VoiceOver and TalkBack put the selection. */
  readonly peak: number;
};

/**
 * `count` equal ranges of samples `from`…`to` (absolute indexes, `values[i - first]`), summarized.
 * Assistive technology reads these instead of every sample of a large series.
 */
export function sampleBins(values: ArrayLike<number>, first: number, from: number, to: number, count: number): SampleBin[] {
  const low = Math.max(from, first);
  const high = Math.min(to, first + values.length - 1);
  if (high < low || count <= 0) return [];
  const n = high - low + 1;
  const total = Math.min(count, n);
  const bins: SampleBin[] = [];
  for (let bin = 0; bin < total; bin++) {
    const a = low + Math.floor((bin * n) / total);
    const b = low + Math.floor(((bin + 1) * n) / total) - 1;
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    let finite = 0;
    let peak = a;
    for (let index = a; index <= b; index++) {
      const value = values[index - first]!;
      if (!Number.isFinite(value)) continue;
      if (value > max) peak = index;
      min = Math.min(min, value);
      max = Math.max(max, value);
      sum += value;
      finite++;
    }
    bins.push(
      finite
        ? { from: a, to: b, min, max, mean: sum / finite, peak }
        : { from: a, to: b, min: Number.NaN, max: Number.NaN, mean: Number.NaN, peak },
    );
  }
  return bins;
}
