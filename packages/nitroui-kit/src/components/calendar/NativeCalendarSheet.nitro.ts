import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeCalendarSheet";

/**
 * A bottom sheet that presents its children, laid out by the renderer at the host's frame size.
 * iOS presents a `UISheetPresentationController` with a custom detent of the content height and a
 * grabber; Android presents a Material `BottomSheetDialog` expanded to the content height.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativeCalendarSheet" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeCalendarSheet" } })
export declare class NativeCalendarSheet extends View {
  public constructor();
  open: boolean;
  /** The sheet's spoken name. */
  label: string;
  dark: boolean;
  animatePresentation: boolean;
  /** Swipe down, the backdrop and Escape dismiss the sheet. */
  dismissible: boolean;
  grabber: boolean;
  sheetColor: number | undefined;
  backdropColor: number | undefined;
  sheetCornerRadius: number;
  /** Focus returns here after dismissal. */
  returnFocus: View | undefined;
  /** The person dismissed the sheet without a choice. */
  onDismiss: (() => void) | undefined;
}
