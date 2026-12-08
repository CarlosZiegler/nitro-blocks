/**
 * Large data for the cartesian charts: past `LARGE_SERIES_POINTS` points a line chart hands its
 * values to the native host once (`replaceSamples`) instead of sending path data, and the host
 * reduces them to the screen in the shared C++ core. VoiceOver and TalkBack read summaries of
 * equal ranges (`sampleBins`) instead of one label per point.
 */
import { finite, type ChartValue } from "../geometry";
import { sampleBins } from "../reduce";
import { formatChartNumber, joinPointText } from "../format";

/** Points per series above which a line chart draws from samples. */
export const LARGE_SERIES_POINTS = 2000;
/** Ranges assistive technology steps through on a large chart. */
export const ACCESSIBILITY_BINS = 24;

export type SeriesValues = readonly ChartValue[] | Float64Array;

/** The values as a `Float64Array`'s own buffer, missing values as NaN. */
export function toSamples(values: SeriesValues, count = values.length): ArrayBuffer {
  if (values instanceof Float64Array && values.byteOffset === 0 && values.length === count) {
    return values.buffer.byteLength === count * 8 ? (values.buffer as ArrayBuffer) : (values.slice().buffer as ArrayBuffer);
  }
  const out = new Float64Array(count);
  for (let index = 0; index < count; index++) {
    const value = values[index];
    out[index] = finite(value) ? value : Number.NaN;
  }
  return out.buffer as ArrayBuffer;
}

/** The finite values as plain numbers, for the bins. */
function numeric(values: SeriesValues, count: number): ArrayLike<number> {
  if (values instanceof Float64Array) return values;
  const out = new Float64Array(count);
  for (let index = 0; index < count; index++) {
    const value = values[index];
    out[index] = finite(value) ? value : Number.NaN;
  }
  return out;
}

/**
 * One spoken label per range of points: the first and last category, then each series' lowest and
 * highest value, formatted by the chart's own formatter.
 */
export function binLabels(
  series: readonly { label: string; values: SeriesValues }[],
  categories: readonly string[],
  count: number,
  format: (value: number, seriesIndex: number) => string = (value) => formatChartNumber(value),
  bins = ACCESSIBILITY_BINS,
): string[] {
  if (!series.length || count <= 0) return [];
  const perSeries = series.map((entry) => sampleBins(numeric(entry.values, count), 0, 0, count - 1, bins));
  return perSeries[0]!.map((bin, index) =>
    joinPointText([
      bin.from === bin.to ? categories[bin.from] : joinPointText([categories[bin.from], categories[bin.to]]).replace(", ", " – "),
      ...perSeries.map((entries, seriesIndex) => {
        const entry = entries[index];
        if (!entry || !Number.isFinite(entry.min)) return undefined;
        const range = entry.min === entry.max ? format(entry.min, seriesIndex) : `${format(entry.min, seriesIndex)} – ${format(entry.max, seriesIndex)}`;
        return series.length > 1 ? `${series[seriesIndex]!.label} ${range}` : range;
      }),
    ]),
  );
}

