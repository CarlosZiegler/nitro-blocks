import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeScrollEdges";

/** What a drag on the wrapped list does to the software keyboard. */
export type ScrollKeyboardDismiss = "none" | "interactive" | "onDrag";

/**
 * Wraps one NitroUI `List` and reaches the platform scroll view inside it. It reports when the
 * scroll position enters or leaves the zone near either end, so JavaScript hears about crossings
 * instead of every frame, and it can flip the list so its first item sits at the bottom (a chat).
 */
@iOS({ language: "swift", implementation: { className: "HybridNativeScrollEdges" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeScrollEdges" } })
export declare class NativeScrollEdges extends View {
  public constructor();
  /** Points from the start edge inside which the position counts as near the start. */
  startThreshold: number;
  /** Points from the end edge inside which the position counts as near the end. */
  endThreshold: number;
  /**
   * Flips the wrapped scroll view vertically: its start edge is at the bottom and new content
   * at the start never moves what the person reads. Each cell flips its content back.
   */
  inverted: boolean;
  keyboardDismiss: ScrollKeyboardDismiss;
  /**
   * Called when either flag changes, and again while near the end when the content grows, so
   * a loader can ask for the next page. The first call reports the initial position.
   */
  onEdgesChange: ((nearStart: boolean, nearEnd: boolean) => void) | undefined;
  /** Scrolls to the start edge: the top, or the bottom of an inverted list. */
  scrollToStart(animated: boolean): void;
}
