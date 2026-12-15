import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";
import type { NativePersistentSheet } from "./NativePersistentSheet.nitro";

export * from "#nitro/NativeSheetFollower";

/**
 * `ride` moves the view up with the sheet's top edge and fades it out between the two highest
 * detents. `scrim` stays in place and fades in between the two highest detents; a tap on it lowers
 * the sheet one detent.
 */
export type SheetFollowerEffect = "ride" | "scrim";

/** A view that tracks a mounted sheet natively on every frame. */
@iOS({ language: "swift", implementation: { className: "HybridNativeSheetFollower" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeSheetFollower" } })
export declare class NativeSheetFollower extends View {
  public constructor();
  sheet: NativePersistentSheet | undefined;
  effect: SheetFollowerEffect;
  /** Opacity the scrim reaches at the highest detent. */
  maxOpacity: number;
  /**
   * In a right-to-left layout, mirror the view's horizontal position within its container, so a
   * control laid out at the right edge sits at the left edge.
   */
  mirrorForRightToLeft: boolean;
}
