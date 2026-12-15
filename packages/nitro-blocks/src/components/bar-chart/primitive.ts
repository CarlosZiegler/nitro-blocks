import { definePrimitive, type ActionSource, type ChangeStatus } from "../../core";
import {
  BAR_FIELDS,
  barExtent,
  barGeometry,
  finite,
  formatChartNumber,
  joinPointText,
  seriesLength,
  unitX,
  unitY,
  valueAxis,
  type BarLayout,
  type BarOrientation,
  type ChartSeries,
  type DomainOptions,
} from "../../charts";
import { thinLabels, thinTicks, type CartesianState, type ChartStatus } from "../../charts/ui/model";

/** `grouped` puts series side by side in each category; `stacked` piles them up. */
export type BarChartVariant = BarLayout;
export type BarChartSize = "sm" | "md" | "lg";
export type BarChartState = CartesianState;

export type BarChartSnapshot = {
  /** Selected category index, or null. */
  readonly selected: number | null;
  readonly count: number;
  readonly series: number;
  readonly status: ChartStatus;
};

export interface BarChartActions {
  /** Select a category, as a tap would. */
  selectBar(index: number, source?: ActionSource): ChangeStatus;
  clearSelection(source?: ActionSource): ChangeStatus;
  getState(): BarChartSnapshot;
}

/** The cartesian frame's parts (`cartesianParts`), spelled out for the skill reference. */
export const barChartPrimitive = definePrimitive<BarChartState, BarChartActions>()({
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

export function barChartHeight(size: BarChartSize): number {
  if (size === "sm") return 140;
  if (size === "lg") return 260;
  return 200;
}

export type BarModelInput = {
  categories: readonly string[];
  series: readonly ChartSeries[];
  status: ChartStatus;
  layout?: BarLayout;
  orientation?: BarOrientation;
  yDomain?: DomainOptions;
  references?: readonly { value: number; label?: string }[];
  formatValue?: (value: number, series: ChartSeries) => string;
  formatPoint?: (index: number) => string;
  maxLabels?: number;
  gap?: number;
  roundBase?: boolean;
  /** Leave room past the longest bar for its value label. */
  valueHeadroom?: boolean;
};

/**
 * A value label in unit space. `side` is 1 when the label sits past the positive end of its bar
 * (above, or right for horizontal bars) and -1 past a negative end (below, or left).
 */
export type BarValueLabel = { key: string; x: number; y: number; text: string; side: 1 | -1 };

/** Placeholder heights drawn in the track color while bars load. */
export const loadingBars: readonly number[] = [0.45, 0.7, 0.55, 0.85, 0.6, 0.75, 0.5];

/** The value axis, bar records, labels and spoken text of a bar chart. Pure, so it is tested directly. */
export function buildBarModel(input: BarModelInput) {
  const { categories, series, status, layout = "grouped", orientation = "vertical" } = input;
  const horizontal = orientation === "horizontal";
  const ready = status === "ready";
  const source: readonly ChartSeries[] = ready
    ? series
    : status === "loading"
      ? [{ key: "loading", label: "", values: loadingBars }]
      : [];
  const count = ready ? Math.max(seriesLength(series), categories.length) : seriesLength(source);
  const extent = barExtent(source, ready ? layout : "grouped");
  for (const reference of input.references ?? []) extent.push(reference.value);
  if (input.valueHeadroom) {
    const high = Math.max(...extent);
    const low = Math.min(...extent);
    if (high > 0) extent.push(high * 1.14);
    if (low < 0) extent.push(low * 1.14);
  }
  const axis = ready ? valueAxis(extent, { includeZero: true, tickCount: 4, ...input.yDomain }) : valueAxis([0, 1], { includeZero: true });
  const toUnit = (value: number) => (horizontal ? unitX(value, axis) : unitY(value, axis));
  const format = (value: number, entry: ChartSeries) => input.formatValue?.(value, entry) ?? formatChartNumber(value);
  const ticks = thinTicks(axis.ticks, horizontal ? 5 : 6).map((value) => ({
    value,
    at: toUnit(value),
    text: input.formatValue && series[0] ? input.formatValue(value, series[0]) : formatChartNumber(value),
  }));
  const geometry = barGeometry(source, axis, {
    layout: ready ? layout : "grouped",
    orientation,
    gap: input.gap,
    roundBase: input.roundBase,
    // One count for labels, bars and selection: a category without a value draws no bar.
    count,
  });
  const valueText = (seriesIndex: number, index: number) => {
    const entry = series[seriesIndex];
    const value = entry?.values[index];
    return ready && entry && finite(value) ? format(value, entry) : undefined;
  };
  const pointLabels = ready
    ? Array.from({ length: count }, (_, index) =>
        input.formatPoint
          ? input.formatPoint(index)
          : joinPointText([
              categories[index],
              ...series.map((entry, seriesIndex) => {
                const text = valueText(seriesIndex, index);
                return text === undefined ? undefined : series.length > 1 ? `${entry.label} ${text}` : text;
              }),
            ]),
      )
    : [];
  const values: number[] = [];
  if (ready)
    for (const entry of series)
      for (let index = 0; index < count; index++) {
        const value = entry.values[index];
        values.push(finite(value) ? value : Number.NaN);
      }
  // Value labels sit past the end of each bar. A stack gets one label at each end it has: the
  // positive total above (or right of) its positive pile and the negative total below its negative
  // pile, so a label never names a point inside a bar.
  const valueLabels: BarValueLabel[] = [];
  if (ready) {
    if (layout === "stacked") {
      for (let index = 0; index < count; index++) {
        let above = 0;
        let below = 0;
        let anyAbove = false;
        let anyBelow = false;
        for (const entry of series) {
          const value = entry.values[index];
          if (!finite(value)) continue;
          if (value >= 0) {
            above += value;
            anyAbove = true;
          } else {
            below += value;
            anyBelow = true;
          }
        }
        const center = geometry.slots[index]!;
        const text = (total: number) => (series[0] ? format(total, series[0]) : formatChartNumber(total));
        for (const [key, total, side, present] of [
          ["above", above, 1, anyAbove],
          ["below", below, -1, anyBelow],
        ] as const) {
          if (!present) continue;
          const along = toUnit(total);
          valueLabels.push({
            key: `${key}-${index}`,
            x: horizontal ? along : center,
            y: horizontal ? center : along,
            text: text(total),
            side,
          });
        }
      }
    } else {
      for (let bar = 0; bar * BAR_FIELDS < geometry.bars.length; bar++) {
        const base = bar * BAR_FIELDS;
        const seriesIndex = geometry.bars[base + 4]!;
        const index = geometry.bars[base + 5]!;
        const text = valueText(seriesIndex, index);
        if (text === undefined) continue;
        const value = series[seriesIndex]?.values[index];
        const center = (geometry.bars[base]! + geometry.bars[base + 1]!) / 2;
        const end = geometry.bars[base + 3]!;
        valueLabels.push({
          key: `${seriesIndex}-${index}`,
          x: horizontal ? end : center,
          y: horizontal ? center : end,
          text,
          side: finite(value) && value < 0 ? -1 : 1,
        });
      }
    }
  }
  return {
    axis,
    ticks,
    count: ready ? count : 0,
    bars: geometry.bars,
    slots: geometry.slots,
    pointLabels,
    values,
    valueText,
    valueLabels,
    references: (input.references ?? []).map((reference) => toUnit(reference.value)),
    labelIndices: ready ? thinLabels(categories.length, input.maxLabels ?? (horizontal ? 12 : 7)) : [],
  };
}

export type BarModel = ReturnType<typeof buildBarModel>;
