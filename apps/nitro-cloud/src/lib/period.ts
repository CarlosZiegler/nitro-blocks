/** The chart windows a card can switch between, in days. */
export const periods = [7, 14, 30] as const;
export type Period = (typeof periods)[number];

export function periodLabel(days: number): string {
  return `Last ${days} days`;
}
