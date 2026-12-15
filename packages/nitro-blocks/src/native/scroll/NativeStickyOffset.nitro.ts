import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeStickyOffset";

/**
 * Pins its content to the leading edge of the nearest horizontal scroll view around it, like a
 * table's first column. The native view follows the scroll offset with a translation on the UI
 * thread, so horizontal scrolling never calls into JavaScript. Vertical lists in between are skipped.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativeStickyOffset" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeStickyOffset" } })
export declare class NativeStickyOffset extends View {
  public constructor();
  /** False leaves the content where layout put it. */
  enabled: boolean;
}
