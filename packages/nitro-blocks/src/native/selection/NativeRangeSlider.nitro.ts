import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeRangeSlider";

/** Identifies the lower or upper thumb of a RangeSlider. */
export type RangeThumb = "min" | "max";

/**
 * Native two-thumb range slider with an optional live-coloured histogram behind the track.
 * iOS draws a custom UIControl with two adjustable UIAccessibilityElements; Android wraps Material
 * RangeSlider with a synchronized native histogram Canvas. Dragging, non-crossing clamping,
 * histogram recolouring and haptic ticks run natively on the UI thread.
 * Touch drags deliver the final changed tuple once on release, unless `liveDrag` is set.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativeRangeSlider" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeRangeSlider" } })
export declare class NativeRangeSlider extends View {
  public constructor();
  /** Accessible group name of the range slider. */
  label: string;
  /** Localized accessible name for the minimum thumb (e.g. "Minimum"). */
  minLabel: string;
  /** Localized accessible name for the maximum thumb (e.g. "Maximum"). */
  maxLabel: string;
  disabled: boolean;
  /**
   * When true, touch drags also report every changed snapped tuple through `onChange` while the
   * finger moves (non-blocking). When false, a touch drag reports once, on release.
   */
  liveDrag: boolean;
  reducedMotion: boolean;
  /** Normalized step increment in [0, 1]; 0 means continuous. */
  stepFraction: number;
  /** Minimum normalized separation between thumbs in [0, 1]. */
  minDistanceFraction: number;
  activeColor: number;
  inactiveColor: number;
  thumbColor: number;
  thumbBorderColor: number;
  histogramActiveColor: number;
  histogramInactiveColor: number;
  /** Normalized bar heights in [0, 1]. Empty array hides the histogram. */
  histogram: number[];
  /** Height of the histogram region in points/dp when `histogram` is non-empty. */
  histogramHeight: number;

  onStart: ((thumb: RangeThumb) => void) | undefined;
  onChange: ((low: number, high: number, thumb: RangeThumb, fromTouch: boolean) => void) | undefined;
  onEnd: ((completed: boolean) => void) | undefined;
  onAdjust: ((thumb: RangeThumb, increment: boolean) => void) | undefined;

  /** Synchronize normalized [low, high] positions (0..1) and spoken descriptions for both thumbs. */
  setValues(low: number, high: number, lowDescription: string, highDescription: string): void;
}
