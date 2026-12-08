import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeDockBar";

/**
 * A bar placed as a sibling of a scroll view. The native view watches that scroll view and reports
 * whether the content's bottom edge has passed the bar's top. JavaScript hears the boolean only
 * when it flips. The host does not change the scroll view's content inset, and it does not move
 * for the keyboard: React applies that inset.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativeDockBar" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeDockBar" } })
export declare class NativeDockBar extends View {
  public constructor();
  /** `true` when scrolled content extends under this bar. */
  onOccludedChange: ((occluded: boolean) => void) | undefined;
}
