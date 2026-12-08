import { definePrimitive, type ActionSource, type ChangeStatus } from "../../core";
import type { EffectTone } from "../../native/effects/model";

/** The color source of the beam. */
export type BorderBeamTone = EffectTone;
/** `sm` for inputs and chips, `md` for cards, `lg` for hero surfaces. */
export type BorderBeamSize = "sm" | "md" | "lg";

export type BorderBeamState = {
  /** The beam is shown and travels. */
  readonly active: boolean;
  /** The beam's clock runs: active, not paused and motion is not reduced. */
  readonly animated: boolean;
  readonly reducedMotion: boolean;
};

export interface BorderBeamActions {
  getState(): BorderBeamState;
  /** Shows or hides the beam. A controlled root returns `requested` until its owner re-renders. */
  setActive(active: boolean, source?: ActionSource): ChangeStatus;
}

export const borderBeamPrimitive = definePrimitive<BorderBeamState, BorderBeamActions>()({
  parts: ["root", "beam"],
});

/**
 * Line width and glow bleed in points, and the beam's length as a fraction of the outline.
 * The bleed lets the glow spread past the edge when the parent does not clip.
 */
export const borderBeamMetrics: Record<BorderBeamSize, { line: number; length: number; bleed: number }> = {
  sm: { line: 1, length: 0.16, bleed: 6 },
  md: { line: 1.5, length: 0.22, bleed: 8 },
  lg: { line: 2, length: 0.3, bleed: 10 },
};

/** The beam fades out rather than stopping where it is, and fades in again when reactivated. */
export function borderBeamStage(active: boolean): number {
  return active ? 1 : 0;
}

/** A clock runs only for a visible beam the person has not asked to keep still. */
export function borderBeamAnimates(active: boolean, animated: boolean): boolean {
  return active && animated;
}
