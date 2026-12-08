import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativePersistentSheet";

/** One resting height. Exactly one field is above zero. */
export interface PersistentSheetDetent {
  /** Share of the container height, above zero and at most one. */
  fraction: number;
  /** Fixed height in points (dp on Android). */
  points: number;
}

/**
 * The panel of a non-modal sheet embedded in the screen, like the place sheet of a maps app. It
 * fills its container in layout and rests translated down so only the active detent shows. The
 * native view owns the drag, the hand-off with the scroll view under the finger, velocity snapping
 * and the spring, so no JavaScript runs per frame. Touches above the panel reach the content
 * behind it.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativePersistentSheet" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativePersistentSheet" } })
export declare class NativePersistentSheet extends View {
  public constructor();
  /** Increasing resting heights once resolved against the container. */
  detents: PersistentSheetDetent[];
  /** Spring response in seconds and damping ratio, from `motion.spring`. */
  springResponse: number;
  springDamping: number;
  /** Settle without a spring, e.g. when the person asked for reduced motion. */
  reduceMotion: boolean;
  /** False stops the drag, the handle, the scrim tap and escape; `snapTo` still applies. */
  dragEnabled: boolean;
  /** Move to the top detent when a text field inside the panel gains focus. */
  expandOnKeyboard: boolean;
  /** Accessibility name of the panel, announced as a group. */
  label: string;
  /**
   * The person chose another detent (`drag`, `handle`, `scrim`, `keyboard`, `escape` or
   * `accessibility`). Called when the sheet starts moving there, not when it comes to rest.
   */
  onSnap: ((index: number, reason: string) => void) | undefined;
  /** Visible height in points and progress from the lowest (0) to the highest (1) detent, at most once per frame. */
  onPosition: ((height: number, progress: number) => void) | undefined;
  /** Moves to a detent; before the first layout it only records the target. */
  snapTo(index: number, animated: boolean): void;
}
