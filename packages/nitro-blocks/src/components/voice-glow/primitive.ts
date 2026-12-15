import { definePrimitive } from "../../core";
import type { EffectTone } from "../../native/effects/model";

/** `listening` follows the level; `processing` gathers the glow into a beam that sweeps while the reply forms. */
export type VoiceGlowStatus = "listening" | "processing";
export type VoiceGlowTone = EffectTone;
/** One size: the glow fills the root, whatever its layout. */
export type VoiceGlowSize = "fill";

export type VoiceGlowState = {
  readonly status: VoiceGlowStatus;
  readonly animated: boolean;
  readonly reducedMotion: boolean;
};

export interface VoiceGlowActions {
  getState(): VoiceGlowState;
}

export const voiceGlowPrimitive = definePrimitive<VoiceGlowState, VoiceGlowActions>()({
  parts: ["root"],
});

export function voiceGlowStage(status: VoiceGlowStatus): number {
  return status === "processing" ? 1 : 0;
}

/** How far up the glow may reach at full level, as a fraction of the root's height. */
export function voiceGlowReach(reach: number | undefined): number {
  if (reach === undefined || !Number.isFinite(reach)) return 0.6;
  return Math.min(1, Math.max(0.1, reach));
}
