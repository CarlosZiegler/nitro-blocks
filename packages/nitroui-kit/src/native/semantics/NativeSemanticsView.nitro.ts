import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeSemanticsView";

export interface AccessibilityAction {
  name: string;
  perform: () => void;
}

@iOS({ language: "swift", implementation: { className: "HybridNativeSemanticsView" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeSemanticsView" } })
export declare class NativeSemanticsView extends View {
  public constructor();
  label: string | undefined;
  role: string | undefined;
  value: string | undefined;
  hint: string | undefined;
  checked: string | undefined;
  selected: boolean;
  disabled: boolean;
  busy: boolean;
  busyLabel: string | undefined;
  heading: boolean;
  accessibilityHidden: boolean;
  actions: AccessibilityAction[];
  onActivate: (() => void) | undefined;
  onActivateWithOrigin: ((fromTouch: boolean) => void) | undefined;
  /** iOS dims an activatable element to this share of its resting opacity while it is pressed. */
  pressedOpacity: number;
  /**
   * Seconds the press highlight takes to fade out. Zero releases it at once and, on Android,
   * swaps the ripple for a static pressed highlight, e.g. when motion is reduced.
   */
  releaseDuration: number;
  /**
   * Above zero, iOS tints the element's background to this opacity while it is pressed instead of
   * dimming it, so the text of a full-width row stays steady. Android keeps its ripple.
   */
  highlightOpacity: number;
  /** The colour of that tint, usually the foreground. */
  highlightColor: number | undefined;
  /** Below one, the element also shrinks to this scale while pressed, e.g. a solid button. */
  pressedScale: number;
  /** Seconds of the critically damped press-in scale, from `motion.duration.pressIn`. */
  pressInDuration: number;
  /** The spring that scales the element back, from `motion.spring.snappy`. */
  scaleReleaseDuration: number;
  scaleReleaseDampingRatio: number;
}
