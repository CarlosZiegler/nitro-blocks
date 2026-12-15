/**
 * Encoders from data to the compact arrays the native chart host draws. Nothing here knows the
 * view's size: every position is in the unit square.
 */
import { curvePath, type Curve } from "./curve";
import { bands, pointPositions, unitX, unitY, type Domain } from "./scale";
import { stackValues } from "./stack";

export type ChartValue = number | null | undefined;

export type ChartSeries = {
  /** Stable identity across data updates; keys the legend and the agent snapshot. */
  key: string;
  /** Localized name, read in the tooltip, the legend and by VoiceOver and TalkBack. */
  label: string;
  /** One value per category or point. `null` leaves a gap. */
  values: readonly ChartValue[];
  /** A color for this series. Defaults to the theme's `chart.series` in order. */
  color?: string;
};

export function finite(value: ChartValue): value is number {
  return value !== null && value !== undefined && Number.isFinite(value);
}

export function seriesLength(series: readonly ChartSeries[]): number {
  return series.reduce((longest, entry) => Math.max(longest, entry.values.length), 0);
}

export type LineGeometry = {
  /** Every series' path, one after another. */
  paths: number[];
  /** Where each series' path starts in `paths`, then `paths.length`. */
  offsets: number[];
  /** x of each point index. */
  pointX: number[];
  /** `[series * count + index]` y of each point, NaN where a value is missing. */
  pointY: number[];
  count: number;
};

export function lineGeometry(
  series: readonly ChartSeries[],
  domain: Domain,
  {
    curve = "monotone",
    positions,
    count: points,
  }: {
    curve?: Curve;
    positions?: readonly number[];
    /** Points per series, such as the category count. Missing values become gaps. Defaults to the longest series. */
    count?: number;
  } = {},
): LineGeometry {
  const count = points ?? seriesLength(series);
  const pointX = positions ? positions.slice(0, count) : pointPositions(count);
  const paths: number[] = [];
  const offsets: number[] = [];
  const pointY: number[] = [];
  for (const entry of series) {
    offsets.push(paths.length);
    const points = pointX.map((x, index) => {
      const value = entry.values[index];
      const y = finite(value) ? unitY(value, domain) : Number.NaN;
      pointY.push(y);
      return { x, y };
    });
    for (const value of curvePath(points, curve)) paths.push(value);
  }
  offsets.push(paths.length);
  return { paths, offsets, pointX, pointY, count };
}

export type BarLayout = "grouped" | "stacked";
export type BarOrientation = "vertical" | "horizontal";

/** Fields of one bar record in `BarGeometry.bars`. */
export const BAR_FIELDS = 7;
/** Corner flags of a bar record: round the end away from the baseline, or the end on it. */
export const ROUND_END = 1;
export const ROUND_START = 2;

export type BarGeometry = {
  /**
   * `BAR_FIELDS` numbers per bar: cross-axis start and end, value-axis start (the baseline side) and
   * end, series index, category index and corner flags. Value positions are along the value axis in
   * unit space: y from the top for vertical bars, x from the left for horizontal bars.
   */
  bars: number[];
  /** Center of each category along the cross axis, where a finger snaps. */
  slots: number[];
  count: number;
};

export function barGeometry(
  series: readonly ChartSeries[],
  domain: Domain,
  {
    layout = "grouped",
    orientation = "vertical",
    gap = 0.28,
    groupGap = 0.12,
    roundBase = false,
    count: categoriesCount,
  }: {
    layout?: BarLayout;
    orientation?: BarOrientation;
    /** Share of each category step left empty between categories. */
    gap?: number;
    /** Share of a category's band left empty between grouped bars. */
    groupGap?: number;
    /** Round the baseline end too, for pill-shaped bars. */
    roundBase?: boolean;
    /** Categories, such as the category label count. Missing values draw no bar. Defaults to the longest series. */
    count?: number;
  } = {},
): BarGeometry {
  const count = categoriesCount ?? seriesLength(series);
  const categories = bands(count, gap);
  // Vertical values grow up from the bottom (unit y); horizontal values grow right (unit x).
  const toAxis = (value: number) => (orientation === "vertical" ? unitY(value, domain) : unitX(value, domain));
  const zero = toAxis(Math.min(Math.max(0, domain.min), domain.max));
  const bars: number[] = [];
  const base = roundBase ? ROUND_START : 0;
  if (layout === "stacked") {
    const stacked = stackValues(
      series.map((entry) => entry.values),
      count,
    );
    // Only the outermost segment on each side of zero gets the rounded end.
    const outer = (index: number, positive: boolean) => {
      for (let s = series.length - 1; s >= 0; s--) {
        const value = series[s]!.values[index];
        if (finite(value) && value !== 0 && value > 0 === positive) return s;
      }
      return -1;
    };
    for (let s = 0; s < series.length; s++) {
      for (let index = 0; index < count; index++) {
        const band = categories[index]!;
        const value = series[s]!.values[index];
        const positive = !finite(value) || value >= 0;
        const from = positive ? stacked.lower[s]![index]! : stacked.upper[s]![index]!;
        const to = positive ? stacked.upper[s]![index]! : stacked.lower[s]![index]!;
        const corners = (outer(index, positive) === s ? ROUND_END : 0) | (from === 0 ? base : 0);
        bars.push(band.start, band.start + band.width, toAxis(from), toAxis(to), s, index, corners);
      }
    }
  } else {
    const inner = bands(series.length, groupGap, 0);
    for (let s = 0; s < series.length; s++) {
      for (let index = 0; index < count; index++) {
        const band = categories[index]!;
        const slot = inner[s]!;
        const value = series[s]!.values[index];
        const start = band.start + slot.start * band.width;
        const end = start + slot.width * band.width;
        const to = finite(value) ? toAxis(Math.min(Math.max(value, domain.min), domain.max)) : zero;
        bars.push(start, end, zero, to, s, index, ROUND_END | base);
      }
    }
  }
  return { bars, slots: categories.map((band) => band.center), count };
}

/** The domain bars need: zero included, stacked totals when stacked. */
export function barExtent(series: readonly ChartSeries[], layout: BarLayout): number[] {
  if (layout === "stacked") {
    const stacked = stackValues(series.map((entry) => entry.values));
    return [stacked.min, stacked.max, 0];
  }
  const values: number[] = [0];
  for (const entry of series) for (const value of entry.values) if (finite(value)) values.push(value);
  return values;
}

export type RingSlice = { key: string; label: string; value: number; color?: string };

/**
 * Ring segments as `[start, end]` pairs, fractions of the sweep. With a `total` larger than the sum
 * the rest of the sweep stays empty, which turns the ring into a progress ring. Negative and missing
 * values count as zero.
 */
export function ringGeometry(values: readonly ChartValue[], total?: number): number[] {
  const safe = values.map((value) => (finite(value) && value > 0 ? value : 0));
  const sum = safe.reduce((a, b) => a + b, 0);
  const whole = total !== undefined && Number.isFinite(total) && total > sum ? total : sum;
  const segments: number[] = [];
  let start = 0;
  for (const value of safe) {
    const end = whole > 0 ? start + value / whole : start;
    segments.push(start, end);
    start = end;
  }
  return segments;
}

/**
 * Each slice's rounded share in percent of the same whole the ring draws: the sum, or a larger
 * `total`. Shares of a full ring are adjusted so the shown numbers add up to 100; with a larger
 * total they add up to the rounded share of the filled part.
 */
export function ringPercents(values: readonly ChartValue[], total?: number): number[] {
  const safe = values.map((value) => (finite(value) && value > 0 ? value : 0));
  const sum = safe.reduce((a, b) => a + b, 0);
  const whole = total !== undefined && Number.isFinite(total) && total > sum ? total : sum;
  if (!whole) return safe.map(() => 0);
  const exact = safe.map((value) => (value / whole) * 100);
  const floors = exact.map(Math.floor);
  let missing = Math.round((sum / whole) * 100) - floors.reduce((a, b) => a + b, 0);
  const order = exact
    .map((value, index) => ({ index, rest: value - floors[index]! }))
    .sort((a, b) => b.rest - a.rest);
  for (const { index } of order) {
    if (missing <= 0) break;
    floors[index]!++;
    missing--;
  }
  return floors;
}
