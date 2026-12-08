/** Pure pieces of the cartesian frame, shared with the primitives and the tests. */
import type { ChartSeries } from "../geometry";

export const cartesianParts = [
  "root",
  "plot",
  "grid",
  "crosshair",
  "xAxis",
  "yAxis",
  "axisLabel",
  "tooltip",
  "tooltipTitle",
  "tooltipRow",
  "tooltipValue",
  "swatch",
  "legend",
  "legendItem",
  "legendLabel",
  "value",
  "valueLabel",
  "status",
] as const;
export type CartesianPart = (typeof cartesianParts)[number];

export type ChartStatus = "ready" | "loading" | "empty" | "error";

/** A series after defaults: always a color. */
export type ResolvedSeries = Required<Pick<ChartSeries, "key" | "label" | "values" | "color">>;

/** What every cartesian chart's style resolvers receive as `state`. */
export type CartesianState = {
  /** Selected index, or -1. */
  readonly selected: number;
  readonly status: ChartStatus;
  /** Series count. */
  readonly series: number;
};

/** Label every n-th category so about `max` fit; always keep the first and the last. */
export function thinLabels(count: number, max: number): number[] {
  if (count <= 0) return [];
  if (count <= max) return Array.from({ length: count }, (_, index) => index);
  const step = Math.ceil((count - 1) / Math.max(max - 1, 1));
  const picked: number[] = [];
  for (let index = 0; index < count - 1; index += step) picked.push(index);
  if (count - 1 - (picked.at(-1) ?? 0) < step / 2) picked.pop();
  picked.push(count - 1);
  return picked;
}

/** Keep at most `max` ticks, taking every other one when there are too many. */
export function thinTicks<T>(ticks: readonly T[], max: number): T[] {
  if (ticks.length <= max) return [...ticks];
  const step = Math.ceil(ticks.length / max);
  return ticks.filter((_, index) => index % step === 0);
}

/** A calm wave the host draws in the track color while data loads. */
export const loadingWave: readonly number[] = [0.62, 0.48, 0.55, 0.36, 0.42, 0.28, 0.34];

/**
 * A gutter wide enough for the longest axis label at the caption size, within `min`…`max` points.
 * An estimate (about 7 points per character at 11 pt), so long labels may still truncate.
 */
export function gutterWidth(texts: readonly string[], min = 28, max = 72): number {
  const longest = texts.reduce((length, text) => Math.max(length, text.length), 0);
  return Math.min(max, Math.max(min, Math.ceil(longest * 7) + 10));
}
