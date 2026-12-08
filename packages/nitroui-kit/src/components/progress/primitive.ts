import type { SharedViewProps } from "nitro-ui-renderer";
import { definePrimitive } from "../../core";

export type ProgressVariant = "bar" | "spinner";
export type ProgressSize = "sm" | "md" | "lg";
export type ProgressIntent = "accent" | "success" | "warning" | "danger";

export type ProgressState = {
  readonly value: number | undefined;
  readonly min: number;
  readonly max: number;
  readonly ratio: number;
  readonly percent: number;
  readonly indeterminate: boolean;
  readonly complete: boolean;
  readonly busy: boolean;
  readonly intent: ProgressIntent;
};

export interface ProgressActions {
  getState(): ProgressState;
}

export const progressPrimitive = definePrimitive<ProgressState, ProgressActions>()({
  parts: ["root", "track", "indicator", "label", "value"],
});

export function computeProgressState({
  value,
  min = 0,
  max = 100,
  variant = "bar",
  intent = "accent",
}: {
  value?: number;
  min?: number;
  max?: number;
  variant?: ProgressVariant;
  intent?: ProgressIntent;
}): ProgressState {
  const safeMin = Number.isFinite(min) ? min : 0;
  const safeMax = Number.isFinite(max) && max > safeMin ? max : safeMin + 100;
  const indeterminate = variant === "spinner" || value === undefined || !Number.isFinite(value);

  if (indeterminate) {
    return {
      value: undefined,
      min: safeMin,
      max: safeMax,
      ratio: 0,
      percent: 0,
      indeterminate: true,
      complete: false,
      busy: true,
      intent,
    };
  }

  const clamped = Math.min(safeMax, Math.max(safeMin, value));
  const ratio = (clamped - safeMin) / (safeMax - safeMin);
  const percent = Math.round(ratio * 100);
  const complete = ratio >= 1;

  return {
    value: clamped,
    min: safeMin,
    max: safeMax,
    ratio,
    percent,
    indeterminate: false,
    complete,
    busy: !complete,
    intent,
  };
}

/** Reduced motion wins, even when the caller passes `animating={true}`. */
export function progressShouldAnimate(reducedMotion: boolean, animating?: boolean): boolean {
  if (reducedMotion) return false;
  return animating ?? true;
}

export function formatProgressValue(
  state: ProgressState,
  format?: (state: ProgressState) => string,
): string {
  if (format) return format(state);
  return state.indeterminate ? "" : `${state.percent}%`;
}

export function mergeProgressHostLayout({
  mode,
  trackStyleLayout,
  indicatorStyleLayout,
  trackLayout,
  indicatorLayout,
}: {
  mode: ProgressVariant;
  trackStyleLayout?: SharedViewProps["layout"];
  indicatorStyleLayout?: SharedViewProps["layout"];
  trackLayout?: SharedViewProps["layout"];
  indicatorLayout?: SharedViewProps["layout"];
}): SharedViewProps["layout"] {
  if (mode === "spinner") {
    return { ...indicatorStyleLayout, ...trackLayout, ...indicatorLayout };
  }
  return { ...trackStyleLayout, ...indicatorStyleLayout, ...trackLayout, ...indicatorLayout };
}

export interface ProgressAnnouncerOptions {
  minIntervalMs?: number;
  minDelta?: number;
  now?: () => number;
}

/**
 * Throttles spoken progress updates so rapid increments do not flood VoiceOver
 * or TalkBack, while always allowing the final completion announcement once.
 */
export function createProgressAnnouncer(options: ProgressAnnouncerOptions = {}) {
  const minIntervalMs = options.minIntervalMs ?? 1000;
  const minDelta = options.minDelta ?? 0.1;
  const now = options.now ?? (() => Date.now());

  let lastTime = -Infinity;
  let lastRatio: number | undefined;
  let announcedComplete = false;

  return {
    shouldAnnounce(state: ProgressState): boolean {
      if (state.indeterminate) return false;
      if (state.complete) {
        if (announcedComplete) return false;
        announcedComplete = true;
        lastRatio = state.ratio;
        lastTime = now();
        return true;
      }
      announcedComplete = false;
      const current = now();
      if (lastRatio === undefined) {
        lastRatio = state.ratio;
        lastTime = current;
        return false;
      }
      const elapsed = current - lastTime;
      const delta = Math.abs(state.ratio - lastRatio);
      if (elapsed >= minIntervalMs && delta >= minDelta) {
        lastRatio = state.ratio;
        lastTime = current;
        return true;
      }
      return false;
    },
    reset() {
      lastTime = -Infinity;
      lastRatio = undefined;
      announcedComplete = false;
    },
  };
}
