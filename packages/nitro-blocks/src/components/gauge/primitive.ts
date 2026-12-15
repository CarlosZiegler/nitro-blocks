import { definePrimitive } from "../../core";

export type GaugeIntent = "accent" | "success" | "warning" | "danger";
export type GaugeSize = "sm" | "md" | "lg";

export type GaugeState = {
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly ratio: number;
  readonly percent: number;
  readonly intent: GaugeIntent;
};

export interface GaugeActions {
  getState(): GaugeState;
}

export const gaugePrimitive = definePrimitive<GaugeState, GaugeActions>()({
  parts: ["root", "ring", "label", "value"],
});

export function gaugePixels(size: GaugeSize): number {
  if (size === "sm") return 48;
  if (size === "lg") return 120;
  return 84;
}

export function computeGaugeState({
  value = 0,
  min = 0,
  max = 100,
  intent = "accent",
}: {
  value?: number;
  min?: number;
  max?: number;
  intent?: GaugeIntent;
}): GaugeState {
  const safeMin = Number.isFinite(min) ? min : 0;
  const safeMax = Number.isFinite(max) && max > safeMin ? max : safeMin + 100;
  const safeValue = Number.isFinite(value) ? value : safeMin;
  const clamped = Math.min(safeMax, Math.max(safeMin, safeValue));
  const ratio = (clamped - safeMin) / (safeMax - safeMin);
  return {
    value: clamped,
    min: safeMin,
    max: safeMax,
    ratio,
    percent: Math.round(ratio * 100),
    intent,
  };
}

/** What VoiceOver and TalkBack read for the ring, for example "64 percent". */
export function formatGaugeSpoken(state: GaugeState, format?: (state: GaugeState) => string): string {
  if (format) return format(state);
  return `${state.percent} percent`;
}

export function formatGaugeDisplay(state: GaugeState): string {
  return `${state.percent}%`;
}

/** Reduced motion always snaps. An explicit `animating` still cannot override that. */
export function gaugeShouldAnimate(reducedMotion: boolean, animating?: boolean): boolean {
  if (reducedMotion) return false;
  return animating ?? true;
}
