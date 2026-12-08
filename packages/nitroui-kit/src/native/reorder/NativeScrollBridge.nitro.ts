import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeScrollBridge";

/**
 * Wraps one NitroUI `List` (or `ScrollView`) and reaches the platform scroll view inside it. It
 * scrolls that view at a steady speed while a drag rests near an edge, and reports when the
 * scroll position changes so JavaScript can measure what is visible.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativeScrollBridge" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeScrollBridge" } })
export declare class NativeScrollBridge extends View {
  public constructor();
  /**
   * Points per second along the vertical axis, applied on every display frame until it is set
   * back to zero. Negative values scroll toward the top. Scrolling stops at either end.
   */
  autoScrollVelocity: number;
  /** Called after the wrapped scroll view moves, at most once per frame. */
  onScroll: (() => void) | undefined;
}
