import { LayoutMetrics } from "./LayoutMetrics.nitro";

let hairline: number | undefined;

/** One physical pixel in points (1/3 on a 3x screen). Read from the platform once per process. */
export function hairlineWidth(): number {
  hairline ??= new LayoutMetrics().hairline;
  return hairline;
}
