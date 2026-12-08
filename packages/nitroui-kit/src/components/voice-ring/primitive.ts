import { definePrimitive } from "../../core";
import type { EffectTone } from "../../native/effects/model";

/** `idle` drifts slowly, `listening` bends with the level, `processing` runs a highlight around the ring. */
export type VoiceRingStatus = "idle" | "listening" | "processing";
export type VoiceRingTone = EffectTone;
export type VoiceRingSize = "sm" | "md" | "lg";

export type VoiceRingState = {
  readonly status: VoiceRingStatus;
  readonly busy: boolean;
  readonly animated: boolean;
  readonly reducedMotion: boolean;
};

export interface VoiceRingActions {
  getState(): VoiceRingState;
}

export const voiceRingPrimitive = definePrimitive<VoiceRingState, VoiceRingActions>()({
  parts: ["root", "ring"],
});

/** Points across the ring and its glow, and the stroke of each loop. */
export const voiceRingMetrics: Record<VoiceRingSize, { size: number; line: number }> = {
  sm: { size: 64, line: 1.25 },
  md: { size: 120, line: 1.75 },
  lg: { size: 200, line: 2.25 },
};

/** The ring's radius as a fraction of half its box, leaving room for the glow and the bend. */
export const VOICE_RING_RADIUS = 0.62;

export function voiceRingStage(status: VoiceRingStatus): number {
  return status === "idle" ? 0 : status === "listening" ? 1 : 2;
}

export function voiceRingBusy(status: VoiceRingStatus): boolean {
  return status === "processing";
}
