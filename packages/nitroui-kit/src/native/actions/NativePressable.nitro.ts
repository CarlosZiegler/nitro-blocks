import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativePressable";

/**
 * One accessible, pressable element around arbitrary content. The platform tracks the touch
 * (press, drag out and back, cancel by a scroll, long press) and reports it; JavaScript decides
 * what a press does and animates the feedback.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativePressable" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativePressable" } })
export declare class NativePressable extends View {
  public constructor();
  label: string | undefined;
  /** `button` or `link`. */
  role: string | undefined;
  hint: string | undefined;
  value: string | undefined;
  selected: boolean;
  disabled: boolean;
  busy: boolean;
  busyLabel: string | undefined;
  /** The smallest touch area in points. It grows around the view without changing its layout. */
  minimumHitSize: number;
  /** How long a touch stays down before `onLongPress`, in seconds. */
  longPressDuration: number;
  /** The name of the assistive action that performs the long press. */
  longPressLabel: string | undefined;
  /** The boolean indicates a physical touch, for touch-only feedback. */
  onPress: ((isTouch: boolean) => void) | undefined;
  onLongPress: ((isTouch: boolean) => void) | undefined;
  /** The finger went down on, left or came back over the view, or the touch ended. */
  onPressedChange: ((pressed: boolean) => void) | undefined;
}
