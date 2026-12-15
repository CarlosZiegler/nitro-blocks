import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativePressScale";

/**
 * Scales its content while the control inside it is pressed. It follows the control's own touch
 * tracking, so a scroll that cancels the touch also releases the scale.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativePressScale" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativePressScale" } })
export declare class NativePressScale extends View {
  public constructor();
  /** Scale while pressed, e.g. 0.97. One disables the effect. */
  pressedScale: number;
  /** Animates between the two scales. False keeps full size, e.g. when motion is reduced. */
  animated: boolean;
  /** Seconds of the critically damped press-in, from `motion.duration.pressIn`. */
  pressInDuration: number;
  /** The release spring, from `motion.spring.snappy`. */
  releaseDuration: number;
  releaseDampingRatio: number;
}
