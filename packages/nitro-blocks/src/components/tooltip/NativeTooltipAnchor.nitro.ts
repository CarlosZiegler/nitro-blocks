import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeTooltipAnchor";

/**
 * Wraps the control a tooltip describes and reports the interactions that reveal it: a long press
 * by touch (which then cancels the control's own press), a pointer hovering over it (iPad and
 * Android with a mouse or trackpad) and keyboard focus moving into it. It never takes a tap.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativeTooltipAnchor" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeTooltipAnchor" } })
export declare class NativeTooltipAnchor extends View {
  public constructor();
  longPress: boolean;
  /** Seconds a finger rests before the long press reveals the tooltip. */
  longPressDuration: number;
  hover: boolean;
  focus: boolean;
  onLongPress: (() => void) | undefined;
  /** The finger that revealed the tooltip lifted or was cancelled. */
  onLongPressEnd: (() => void) | undefined;
  onHoverChange: ((inside: boolean) => void) | undefined;
  onFocusChange: ((focused: boolean) => void) | undefined;
}
