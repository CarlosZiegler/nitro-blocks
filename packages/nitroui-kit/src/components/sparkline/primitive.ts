import { definePrimitive } from "../../core";
import {
  barGeometry,
  finite,
  formatChartNumber,
  lineGeometry,
  valueAxis,
  type ChartValue,
  type Curve,
} from "../../charts";

export type SparklineVariant = "line" | "area" | "bar";
export type SparklineSize = "sm" | "md" | "lg";
/** `auto` is positive when the last value is at or above the first, negative otherwise. */
export type SparklineTone = "accent" | "positive" | "negative" | "auto";

export type SparklineState = {
  /** The tone after `auto` resolved. */
  readonly tone: Exclude<SparklineTone, "auto">;
  readonly count: number;
};

export interface SparklineActions {
  getState(): SparklineState & { readonly first: number | null; readonly last: number | null };
}

export const sparklinePrimitive = definePrimitive<SparklineState, SparklineActions>()({
  parts: ["root", "plot"],
});

/** Width and height of the default sizes, in points. */
export function sparklineSize(size: SparklineSize): { width: number; height: number } {
  if (size === "sm") return { width: 56, height: 20 };
  if (size === "lg") return { width: 120, height: 40 };
  return { width: 80, height: 28 };
}

export function resolveSparklineTone(tone: SparklineTone, values: readonly ChartValue[]): Exclude<SparklineTone, "auto"> {
  if (tone !== "auto") return tone;
  const numbers = values.filter(finite);
  const first = numbers[0];
  const last = numbers.at(-1);
  if (first === undefined || last === undefined) return "accent";
  return last >= first ? "positive" : "negative";
}

/** Geometry for a sparkline: a padded line or bars, no axes. */
export function buildSparklineModel(values: readonly ChartValue[], variant: SparklineVariant, curve: Curve = "monotone") {
  const series = [{ key: "value", label: "", values }];
  const numbers = values.filter(finite);
  if (variant === "bar") {
    const axis = valueAxis(numbers, { includeZero: true, nice: false });
    const geometry = barGeometry(series, axis, { gap: 0.3 });
    return { axis, ...geometry, paths: [] as number[], pathOffsets: [] as number[], pointX: [] as number[], pointY: [] as number[] };
  }
  // A little headroom so the stroke and the end dot are not cut at the edges.
  const raw = valueAxis(numbers, { nice: false });
  const pad = (raw.max - raw.min) * 0.12 || 1;
  const axis = { min: raw.min - pad, max: raw.max + pad, ticks: [] as number[] };
  const geometry = lineGeometry(series, axis, { curve });
  return { axis, bars: [] as number[], slots: [] as number[], count: geometry.count, paths: geometry.paths, pathOffsets: geometry.offsets, pointX: geometry.pointX, pointY: geometry.pointY };
}

/** Default summary: first and last value, locale-neutral. Apps pass their own localized text. */
export function sparklineRange(values: readonly ChartValue[]): { first: number | null; last: number | null; text: string } {
  const numbers = values.filter(finite);
  const first = numbers[0] ?? null;
  const last = numbers.at(-1) ?? null;
  const text = first === null || last === null ? "" : `${formatChartNumber(first)} → ${formatChartNumber(last)}`;
  return { first, last, text };
}
