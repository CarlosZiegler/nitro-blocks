import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";
import type { NativePersistentSheet } from "./NativePersistentSheet.nitro";

export * from "#nitro/NativeSheetHandle";

/**
 * The sheet's grabber as one adjustable accessibility element. Swiping up or down (VoiceOver) or
 * scrolling forward or backward (TalkBack) moves one detent; activating it, or tapping it, moves to
 * the next detent and from the highest back to the lowest.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativeSheetHandle" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeSheetHandle" } })
export declare class NativeSheetHandle extends View {
  public constructor();
  sheet: NativePersistentSheet | undefined;
  label: string;
  /** Spoken value for each detent, in detent order. */
  detentLabels: string[];
  expandLabel: string;
  collapseLabel: string;
  pressOpacity: number;
  pressReleaseDuration: number;
}
