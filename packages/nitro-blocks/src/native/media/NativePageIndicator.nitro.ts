import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";
import type { StripDirection } from "./NativeCarousel.nitro";

export * from "#nitro/NativePageIndicator";

export type PageIndicatorKind = "dots" | "stretch";
export type PageIndicatorSelectReason = "tap" | "accessibility";

/**
 * Dots for a paged strip, drawn natively. With a `linkId` it follows the carousel of the same id
 * on every display frame; otherwise it springs to `progress` when JavaScript changes it. The
 * active dot morphs between neighbours: in `stretch` it grows into a pill and shrinks back as the
 * position passes, in `dots` only its color moves.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativePageIndicator" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativePageIndicator" } })
export declare class NativePageIndicator extends View {
  public constructor();
  count: number;
  /** The selected page, used when `linkId` is empty. */
  progress: number;
  linkId: string;
  /** The strip loops: the position wraps from the last page to the first. */
  loops: boolean;
  kind: PageIndicatorKind;
  /** Points. */
  dotSize: number;
  /** Length of the active pill in `stretch`, in points. */
  activeLength: number;
  spacing: number;
  activeColor: number;
  inactiveColor: number;
  /** Dots drawn at most; the window follows the selection and its edge dots shrink. */
  maxVisible: number;
  direction: StripDirection;
  reducedMotion: boolean;
  springDuration: number;
  springDamping: number;
  interactive: boolean;
  accessibilityText: string;
  /** Spoken value per page, e.g. "Page 2 of 5". */
  accessibilityValues: string[];
  onSelect: ((index: number, reason: PageIndicatorSelectReason) => void) | undefined;
}
