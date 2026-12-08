import { definePrimitive } from "../../core";
import type { EffectTone } from "../../native/effects/model";

/** `idle` waits, `thinking` works on an answer, `speaking` delivers it (and follows `level`). */
export type ThinkingOrbStatus = "idle" | "thinking" | "speaking";
export type ThinkingOrbTone = EffectTone;
/** `sm` sits inline with text, `md` beside a message, `lg` leads an empty conversation. */
export type ThinkingOrbSize = "sm" | "md" | "lg";

export type ThinkingOrbState = {
  readonly status: ThinkingOrbStatus;
  /** The orb is working, so assistive technology hears it as busy. */
  readonly busy: boolean;
  readonly animated: boolean;
  readonly reducedMotion: boolean;
};

export interface ThinkingOrbActions {
  getState(): ThinkingOrbState;
}

export const thinkingOrbPrimitive = definePrimitive<ThinkingOrbState, ThinkingOrbActions>()({
  parts: ["root", "orb"],
});

/** Points across the orb, halo included. */
export const thinkingOrbSizes: Record<ThinkingOrbSize, number> = { sm: 20, md: 40, lg: 64 };

/** The shader blends between these, so a status change eases rather than cuts. */
export function thinkingOrbStage(status: ThinkingOrbStatus): number {
  return status === "idle" ? 0 : status === "thinking" ? 1 : 2;
}

export function thinkingOrbBusy(status: ThinkingOrbStatus): boolean {
  return status === "thinking";
}

/** The level only moves the orb while it speaks. */
export function thinkingOrbLevel(status: ThinkingOrbStatus, level: number): number {
  return status === "speaking" ? level : 0;
}
