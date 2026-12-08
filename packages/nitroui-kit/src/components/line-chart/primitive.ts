import { definePrimitive, type ActionSource, type ChangeStatus } from "../../core";
import {
  curvePath,
  finite,
  formatChartNumber,
  joinPointText,
  lineGeometry,
  pointPositions,
  seriesLength,
  unitY,
  valueAxis,
  type ChartSeries,
  type Curve,
  type DomainOptions,
} from "../../charts";
import { loadingWave, thinLabels, thinTicks, type CartesianState, type ChartStatus } from "../../charts/ui/model";
import { ACCESSIBILITY_BINS, binLabels } from "../../charts/ui/samples";

/** `line` strokes the series; `area` also fills under them. */
export type LineChartVariant = "line" | "area";
export type LineChartSize = "sm" | "md" | "lg";
export type LineChartState = CartesianState;

export type LineChartSnapshot = {
  /** Selected point index, or null. */
  readonly selected: number | null;
  /** Points per series. */
  readonly count: number;
  readonly series: number;
  readonly status: ChartStatus;
};

export interface LineChartActions {
  /** Select a point, as a finger or VoiceOver would. */
  selectPoint(index: number, source?: ActionSource): ChangeStatus;
  clearSelection(source?: ActionSource): ChangeStatus;
  getState(): LineChartSnapshot;
}

/** The cartesian frame's parts (`cartesianParts`), spelled out for the skill reference. */
export const lineChartPrimitive = definePrimitive<LineChartState, LineChartActions>()({
  parts: [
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
  ],
});

export function lineChartHeight(size: LineChartSize): number {
  if (size === "sm") return 140;
  if (size === "lg") return 260;
  return 200;
}

export type LineReference = { value: number; label?: string };
export type LineBand = { from: number; to: number; label?: string };
export type LineMarker = { index: number; series?: string };

export type LineModelInput = {
  categories: readonly string[];
  series: readonly ChartSeries[];
  status: ChartStatus;
  curve?: Curve;
  yDomain?: DomainOptions;
  references?: readonly LineReference[];
  bands?: readonly LineBand[];
  markers?: readonly LineMarker[];
  formatValue?: (value: number, series: ChartSeries) => string;
  formatPoint?: (index: number) => string;
  maxXLabels?: number;
  /** Draw from samples the host keeps: no path data, and spoken labels per range of points. */
  samples?: boolean;
  /** Keys of series that are hidden: still drawn (faded out) but left out of the value axis. */
  hidden?: ReadonlySet<string>;
};

/** The labeled reference lines, at their unit position along the value axis. */
function referenceLabels(references: readonly LineReference[] | undefined, axis: { min: number; max: number }) {
  return (references ?? []).flatMap((reference) =>
    reference.label ? [{ at: unitY(reference.value, axis), text: reference.label }] : [],
  );
}

/**
 * Everything a line chart draws and says, computed once per data change: the value axis, the path
 * data for the host, the spoken label of each point and the guides. Pure, so it is tested directly.
 */
export function buildLineModel(input: LineModelInput) {
  const { categories, series, status, curve = "monotone" } = input;
  const count = Math.max(seriesLength(series), status === "ready" ? categories.length : 0);
  // The extent of the visible series; a hidden one keeps its line but not its share of the axis.
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  for (const entry of series) {
    if (input.hidden?.has(entry.key)) continue;
    for (const value of entry.values) {
      if (!finite(value)) continue;
      if (value < low) low = value;
      if (value > high) high = value;
    }
  }
  const all: number[] = low <= high ? [low, high] : [];
  for (const reference of input.references ?? []) all.push(reference.value);
  const axis = valueAxis(all, { tickCount: 4, ...input.yDomain });
  const format = (value: number, entry: ChartSeries) => input.formatValue?.(value, entry) ?? formatChartNumber(value);
  const ticks = thinTicks(axis.ticks, 6).map((value) => ({
    value,
    at: unitY(value, axis),
    text: input.formatValue && series[0] ? input.formatValue(value, series[0]) : formatChartNumber(value),
  }));

  if (status !== "ready" || count === 0) {
    // Loading draws a quiet placeholder wave; empty and error draw only the grid.
    const placeholder =
      status === "loading" ? curvePath(pointPositions(loadingWave.length).map((x, i) => ({ x, y: loadingWave[i]! }))) : [];
    return {
      axis,
      ticks,
      count: 0,
      positions: [] as number[],
      paths: placeholder,
      pathOffsets: placeholder.length ? [0, placeholder.length] : [],
      pointY: [] as number[],
      pointLabels: [] as string[],
      values: [] as number[],
      references: [] as number[],
      referenceLabels: [] as { at: number; text: string }[],
      bands: [] as number[],
      markers: [] as number[],
      labelIndices: [] as number[],
      valueText: () => undefined as string | undefined,
      lastIndex: -1,
    };
  }

  const valueText = (seriesIndex: number, index: number) => {
    const entry = series[seriesIndex];
    const value = entry?.values[index];
    return entry && finite(value) ? format(value, entry) : undefined;
  };
  if (input.samples) {
    // The host draws the values it was sent; JavaScript keeps only what it says and shows.
    let lastIndex = -1;
    for (let index = count - 1; index >= 0 && lastIndex < 0; index--) if (finite(series[0]?.values[index])) lastIndex = index;
    return {
      axis,
      ticks,
      count,
      positions: pointPositions(count),
      paths: [] as number[],
      pathOffsets: [] as number[],
      pointY: [] as number[],
      pointLabels: binLabels(series, categories, count, (value, seriesIndex) => format(value, series[seriesIndex]!), ACCESSIBILITY_BINS),
      values: [] as number[],
      references: (input.references ?? []).map((reference) => unitY(reference.value, axis)),
      referenceLabels: referenceLabels(input.references, axis),
      bands: (input.bands ?? []).flatMap((band) => [unitY(band.from, axis), unitY(band.to, axis)]),
      markers: [] as number[],
      labelIndices: thinLabels(categories.length, input.maxXLabels ?? 6),
      valueText,
      lastIndex,
    };
  }

  // One count for labels, points and selection: a category without a value is a gap.
  const geometry = lineGeometry(series, axis, { curve, count });
  const pointLabels = Array.from({ length: count }, (_, index) =>
    input.formatPoint
      ? input.formatPoint(index)
      : joinPointText([
          categories[index],
          ...series.map((entry, seriesIndex) => {
            const text = valueText(seriesIndex, index);
            return text === undefined ? undefined : series.length > 1 ? `${entry.label} ${text}` : text;
          }),
        ]),
  );
  const values: number[] = [];
  for (const entry of series) for (let index = 0; index < count; index++) {
    const value = entry.values[index];
    values.push(finite(value) ? value : Number.NaN);
  }
  const markers: number[] = [];
  for (const marker of input.markers ?? []) {
    const seriesIndex = marker.series === undefined ? 0 : series.findIndex((entry) => entry.key === marker.series);
    if (seriesIndex >= 0 && marker.index >= 0 && marker.index < count) markers.push(seriesIndex, marker.index);
  }
  let lastIndex = -1;
  for (let index = count - 1; index >= 0 && lastIndex < 0; index--) if (finite(series[0]?.values[index])) lastIndex = index;
  return {
    axis,
    ticks,
    count,
    positions: geometry.pointX,
    paths: geometry.paths,
    pathOffsets: geometry.offsets,
    pointY: geometry.pointY,
    pointLabels,
    values,
    references: (input.references ?? []).map((reference) => unitY(reference.value, axis)),
    referenceLabels: referenceLabels(input.references, axis),
    bands: (input.bands ?? []).flatMap((band) => [unitY(band.from, axis), unitY(band.to, axis)]),
    markers,
    labelIndices: thinLabels(categories.length, input.maxXLabels ?? 6),
    valueText,
    lastIndex,
  };
}

export type LineModel = ReturnType<typeof buildLineModel>;
