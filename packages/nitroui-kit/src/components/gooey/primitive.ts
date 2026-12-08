import { definePrimitive } from "../../core";
import type { EffectTone } from "../../native/effects/model";

/**
 * `indicator`: a row of dots whose selected segment stretches and melts into the next one as
 * `index` changes. `loader`: three blobs that orbit and merge while work is in progress.
 */
export type GooeyVariant = "indicator" | "loader";
export type GooeyTone = EffectTone;
export type GooeySize = "sm" | "md" | "lg";

export type GooeyState = {
  readonly variant: GooeyVariant;
  /** Segments of the indicator, 1 to 12. */
  readonly count: number;
  /** Selected segment, 0-based and inside `count`. */
  readonly index: number;
  readonly busy: boolean;
  readonly animated: boolean;
  readonly reducedMotion: boolean;
};

export interface GooeyActions {
  getState(): GooeyState;
}

export const gooeyPrimitive = definePrimitive<GooeyState, GooeyActions>()({
  parts: ["root", "blobs"],
});

export const GOOEY_MAX_COUNT = 12;

/** Dot diameter of the indicator and box size of the loader, in points. */
export const gooeyMetrics: Record<GooeySize, { dot: number; loader: number }> = {
  sm: { dot: 6, loader: 24 },
  md: { dot: 8, loader: 40 },
  lg: { dot: 10, loader: 64 },
};

export function gooeyCount(count: number | undefined): number {
  if (count === undefined || !Number.isFinite(count)) return 3;
  return Math.min(GOOEY_MAX_COUNT, Math.max(1, Math.round(count)));
}

export function gooeyIndex(index: number | undefined, count: number): number {
  if (index === undefined || !Number.isFinite(index)) return 0;
  return Math.min(count - 1, Math.max(0, Math.round(index)));
}

/** The indicator's box: room for every dot, the stretched segment and the merge. */
export function gooeyIndicatorBox(count: number, dot: number): { width: number; height: number } {
  return { width: Math.ceil((count - 1) * dot * 2.2 + dot * 3), height: Math.ceil(dot * 3) };
}

/** Language-neutral position, e.g. "2/5", used when the app gives no `valueText`. */
export function gooeyValueText(index: number, count: number): string {
  return `${index + 1}/${count}`;
}

export function gooeyStage(variant: GooeyVariant): number {
  return variant === "loader" ? 1 : 0;
}
