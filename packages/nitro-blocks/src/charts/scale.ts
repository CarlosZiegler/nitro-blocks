/**
 * Scales and ticks shared by every chart family. Geometry is computed once here, in a unit square
 * (x and y from 0 to 1, y pointing down), and the native hosts multiply it by their bounds. The
 * same numbers reach iOS and Android, so both draw the same chart.
 */

export type Domain = { readonly min: number; readonly max: number };

/** Round away the binary noise of `k * step` (0.30000000000000004 → 0.3). */
function clean(value: number) {
  return Number(value.toPrecision(12));
}

/**
 * A step of 1, 2 or 5 times a power of ten that splits `min`…`max` into about `count` intervals.
 * The thresholds are the geometric means between the candidates (√2, √10, √50), so the chosen
 * step is the closest one on a log scale.
 */
export function tickStep(min: number, max: number, count: number): number {
  const span = max - min;
  if (!(span > 0) || !(count > 0) || !Number.isFinite(span)) return 0;
  const raw = span / count;
  const power = Math.floor(Math.log10(raw));
  const base = 10 ** power;
  const error = raw / base;
  const factor = error >= Math.sqrt(50) ? 10 : error >= Math.sqrt(10) ? 5 : error >= Math.SQRT2 ? 2 : 1;
  return clean(factor * base);
}

/** No axis needs more ticks than this; it also bounds the loop for any input. */
export const MAX_TICKS = 1000;

/**
 * Every multiple of the tick step inside `min`…`max`, inclusive. At magnitudes where the step is
 * below the floating-point spacing, neighbouring multiples round to the same number; those
 * duplicates are dropped, so a huge, narrow range yields fewer ticks instead of looping.
 */
export function ticks(min: number, max: number, count: number): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (min === max) return [min];
  const low = Math.min(min, max);
  const high = Math.max(min, max);
  const step = tickStep(low, high, count);
  if (!(step > 0)) return [];
  const first = Math.ceil(clean(low / step));
  const last = Math.floor(clean(high / step));
  const total = Math.min(last - first + 1, MAX_TICKS);
  if (!(total > 0)) return [];
  const values: number[] = [];
  // Count from a bounded index and offset from the first multiple: `first + i` alone stops
  // advancing above 2^53.
  const start = first * step;
  for (let index = 0; index < total; index++) {
    const value = clean(start + index * step);
    if (value < low || value > high) continue;
    if (values.length && value <= values[values.length - 1]!) continue;
    values.push(value);
  }
  return values;
}

/** Widen a domain outward to whole tick steps, so the top and bottom grid lines carry labels. */
export function niceDomain(min: number, max: number, count: number): Domain {
  let low = min;
  let high = max;
  let previous = 0;
  for (let attempt = 0; attempt < 10; attempt++) {
    const step = tickStep(low, high, count);
    if (step === 0 || step === previous) break;
    low = clean(Math.floor(clean(low / step)) * step);
    high = clean(Math.ceil(clean(high / step)) * step);
    previous = step;
  }
  return { min: low, max: high };
}

export type DomainOptions = {
  /** Fixed lower bound. Wins over the data and `includeZero`. */
  min?: number;
  /** Fixed upper bound. */
  max?: number;
  /** Keep zero inside the domain. Bars need it so their length means something. */
  includeZero?: boolean;
  /** Round the bounds outward to tick steps. Default true. */
  nice?: boolean;
  /** About how many tick intervals to aim for. Default 4. */
  tickCount?: number;
};

function finiteOption(value: number | undefined): number | undefined {
  return value !== undefined && Number.isFinite(value) ? value : undefined;
}

export type ValueAxis = Domain & { readonly ticks: readonly number[] };

/** The value domain and its ticks for a set of numbers; missing values are skipped. */
export function valueAxis(values: Iterable<number | null | undefined>, options: DomainOptions = {}): ValueAxis {
  const { includeZero = false, nice = true, tickCount = 4 } = options;
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  for (const value of values) {
    if (value === null || value === undefined || !Number.isFinite(value)) continue;
    if (value < low) low = value;
    if (value > high) high = value;
  }
  if (low > high) {
    low = 0;
    high = 1;
  }
  if (includeZero) {
    low = Math.min(low, 0);
    high = Math.max(high, 0);
  }
  if (low === high) {
    // A flat series still needs a band to sit in: center it, or start at zero.
    const pad = low === 0 ? 1 : Math.abs(low) * 0.1;
    if (includeZero && low >= 0) high = low === 0 ? 1 : low + pad;
    else if (includeZero) low -= pad;
    else {
      low -= pad;
      high += pad;
    }
  }
  // Fixed bounds count only when they are finite numbers; NaN or Infinity fall back to the data.
  const fixedMin = finiteOption(options.min);
  const fixedMax = finiteOption(options.max);
  if (fixedMin !== undefined) low = fixedMin;
  if (fixedMax !== undefined) high = fixedMax;
  if (!(high > low)) {
    if (fixedMax !== undefined && fixedMin === undefined) low = high - 1;
    else high = low + 1;
  }
  const fixedBounds = fixedMin !== undefined && fixedMax !== undefined;
  const domain = nice && !fixedBounds ? niceDomain(low, high, tickCount) : { min: low, max: high };
  let min = fixedMin ?? domain.min;
  let max = fixedMax ?? domain.max;
  if (!Number.isFinite(min) || !Number.isFinite(max) || !(max > min)) {
    // Data near the limits of a double can still overflow while rounding outward.
    min = Number.isFinite(low) ? low : 0;
    max = Number.isFinite(high) && high > min ? high : min + 1;
  }
  return { min, max, ticks: ticks(min, max, tickCount) };
}

/** A value's vertical position in the unit square: 0 at the top (the domain max), 1 at the bottom. */
export function unitY(value: number, domain: Domain): number {
  const span = domain.max - domain.min;
  if (!(span > 0)) return 0.5;
  return 1 - (value - domain.min) / span;
}

/** A value's horizontal position in the unit square, 0 at the domain min. */
export function unitX(value: number, domain: Domain): number {
  const span = domain.max - domain.min;
  if (!(span > 0)) return 0.5;
  return (value - domain.min) / span;
}

/** Evenly spaced point positions from edge to edge. A single point sits in the middle. */
export function pointPositions(count: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [0.5];
  return Array.from({ length: count }, (_, index) => index / (count - 1));
}

export type Band = { readonly start: number; readonly width: number; readonly center: number };

/**
 * Bands for categories along one unit axis, the way bars sit in their slots. `inner` is the share of
 * each step left empty between bands, `outer` the share of a step kept at both ends.
 */
export function bands(count: number, inner = 0.2, outer = inner / 2): Band[] {
  if (count <= 0) return [];
  const safeInner = Math.min(Math.max(inner, 0), 0.95);
  const safeOuter = Math.max(outer, 0);
  const step = 1 / Math.max(count - safeInner + safeOuter * 2, 1e-9);
  const width = step * (1 - safeInner);
  return Array.from({ length: count }, (_, index) => {
    const start = step * (safeOuter + index);
    return { start, width, center: start + width / 2 };
  });
}
