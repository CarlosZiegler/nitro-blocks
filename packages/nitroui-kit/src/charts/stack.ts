/**
 * Stacking for bars and areas. Positive values pile up from zero and negative values pile down from
 * zero, each series in order, so a mixed series never hides behind another one.
 */

export type Stacked = {
  /** `[series][index]` lower end of each segment, in data units. */
  readonly lower: readonly (readonly number[])[];
  /** `[series][index]` upper end of each segment. */
  readonly upper: readonly (readonly number[])[];
  /** Smallest lower end and largest upper end over every index. */
  readonly min: number;
  readonly max: number;
};

/** `count` sets how many indexes to stack; it defaults to the longest series, and missing values count as zero. */
export function stackValues(series: readonly (readonly (number | null | undefined)[])[], count?: number): Stacked {
  const length = count ?? series.reduce((longest, values) => Math.max(longest, values.length), 0);
  const above = Array.from({ length }, () => 0);
  const below = Array.from({ length }, () => 0);
  const lower: number[][] = [];
  const upper: number[][] = [];
  let min = 0;
  let max = 0;
  for (const values of series) {
    const low: number[] = [];
    const high: number[] = [];
    for (let index = 0; index < length; index++) {
      const raw = values[index];
      const value = raw === null || raw === undefined || !Number.isFinite(raw) ? 0 : raw;
      if (value >= 0) {
        low.push(above[index]!);
        above[index]! += value;
        high.push(above[index]!);
      } else {
        high.push(below[index]!);
        below[index]! += value;
        low.push(below[index]!);
      }
      min = Math.min(min, below[index]!);
      max = Math.max(max, above[index]!);
    }
    lower.push(low);
    upper.push(high);
  }
  return { lower, upper, min, max };
}

/** Each segment's share of its index's total, for 100% stacks. A zero total gives zeros. */
export function normalizeStack(series: readonly (readonly (number | null | undefined)[])[]): number[][] {
  const length = series.reduce((longest, values) => Math.max(longest, values.length), 0);
  const totals = Array.from({ length }, (_, index) =>
    series.reduce((sum, values) => sum + Math.abs(Number.isFinite(values[index]) ? (values[index] as number) : 0), 0),
  );
  return series.map((values) =>
    totals.map((total, index) => {
      const value = values[index];
      if (!total || value === null || value === undefined || !Number.isFinite(value)) return 0;
      return value / total;
    }),
  );
}
