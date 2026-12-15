import { definePrimitive } from "../../core";
import type { EffectTone } from "../../native/effects/model";

/** `generating` churns a mosaic over a blur; `complete` dissolves it into the content. */
export type GenerationLoaderStatus = "generating" | "complete";
export type GenerationLoaderTone = EffectTone;
/** One size: the loader takes the root's layout, usually the image's aspect ratio. */
export type GenerationLoaderSize = "content";

export type GenerationLoaderState = {
  readonly status: GenerationLoaderStatus;
  readonly busy: boolean;
  readonly animated: boolean;
  readonly reducedMotion: boolean;
};

export interface GenerationLoaderActions {
  getState(): GenerationLoaderState;
}

export const generationLoaderPrimitive = definePrimitive<GenerationLoaderState, GenerationLoaderActions>()({
  parts: ["root", "content"],
});

/** Seconds the reveal takes unless `revealDuration` says otherwise. */
export const GENERATION_REVEAL_SECONDS = 1.1;
/** Points per mosaic cell unless `cellSize` says otherwise. */
export const GENERATION_CELL_POINTS = 8;

export function generationLoaderStage(status: GenerationLoaderStatus): number {
  return status === "complete" ? 1 : 0;
}

/**
 * The reveal's length. Reduced motion snaps to the content; an invalid or negative duration
 * falls back to the default.
 */
export function generationRevealSeconds(reducedMotion: boolean, seconds: number | undefined): number {
  if (reducedMotion) return 0;
  return seconds !== undefined && Number.isFinite(seconds) && seconds >= 0 ? seconds : GENERATION_REVEAL_SECONDS;
}

/** Cells between 4 and 32 points. */
export function generationCellSize(points: number | undefined): number {
  if (points === undefined || !Number.isFinite(points)) return GENERATION_CELL_POINTS;
  return Math.min(32, Math.max(4, points));
}
