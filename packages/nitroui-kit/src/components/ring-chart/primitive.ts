import { definePrimitive, type ActionSource, type ChangeStatus } from "../../core";
import { formatChartNumber, joinPointText, ringGeometry, ringPercents, type RingSlice } from "../../charts";

export type RingChartVariant = "ring" | "half";
export type RingChartSize = "sm" | "md" | "lg";

export type RingChartState = {
  /** Selected segment, or -1. */
  readonly selected: number;
  readonly count: number;
};

export type RingChartSnapshot = {
  readonly selected: number | null;
  readonly count: number;
  readonly total: number;
};

export interface RingChartActions {
  /** Select a segment, as a tap would. */
  selectSegment(index: number, source?: ActionSource): ChangeStatus;
  clearSelection(source?: ActionSource): ChangeStatus;
  getState(): RingChartSnapshot;
}

export const ringChartPrimitive = definePrimitive<RingChartState, RingChartActions>()({
  parts: ["root", "ring", "center", "value", "caption", "legend", "legendItem", "swatch", "legendLabel", "legendValue"],
});

/** Diameter and stroke width of each size, in points. */
export function ringChartMetrics(size: RingChartSize): { diameter: number; thickness: number } {
  if (size === "sm") return { diameter: 112, thickness: 10 };
  if (size === "lg") return { diameter: 220, thickness: 20 };
  return { diameter: 168, thickness: 16 };
}

export type RingModelInput = {
  data: readonly RingSlice[];
  total?: number;
  formatValue?: (value: number) => string;
  formatSegment?: (index: number) => string;
};

/** Segments, shares and spoken labels of a ring. Pure, so it is tested directly. */
export function buildRingModel({ data, total, formatValue, formatSegment }: RingModelInput) {
  const values = data.map((slice) => slice.value);
  const segments = ringGeometry(values, total);
  // Shares of the same whole the arcs use, so a 25-of-100 progress ring says 25%.
  const percents = ringPercents(values, total);
  const sum = values.reduce((a, b) => a + (Number.isFinite(b) && b > 0 ? b : 0), 0);
  const format = (value: number) => formatValue?.(value) ?? formatChartNumber(value);
  const labels = data.map((slice, index) =>
    formatSegment ? formatSegment(index) : joinPointText([slice.label, format(slice.value), `${percents[index]}%`]),
  );
  return { segments, percents, sum, labels, format, values };
}
