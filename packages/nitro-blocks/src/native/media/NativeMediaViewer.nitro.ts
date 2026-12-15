import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeMediaViewer";

export type ViewerDismissReason = "swipe" | "escape";

/**
 * Presents its children full screen above the app: the first child is the stage (the pager of
 * zoomable images), the others are chrome. The scrim is a separate fixed layer that only fades;
 * the image flies between `sourceView` and its fitted frame while the scrim fades in parallel.
 * A downward drag on an unzoomed image moves the stage and fades the scrim with the distance.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativeMediaViewer" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeMediaViewer" } })
export declare class NativeMediaViewer extends View {
  public constructor();
  /** The thumbnail of the current image. The image grows from it and returns to it. */
  sourceView: View | undefined;
  scrimColor: number;
  dark: boolean;
  /** Use opacity for the transition and drag feedback. */
  reducedMotion: boolean;
  springDuration: number;
  springDamping: number;
  /** Spoken when the viewer appears. */
  accessibilityText: string;
  /**
   * The load state of the image the stage is about to show: `""` (unknown), `"loading"`,
   * `"loaded"` or `"error"`. Native keeps the thumbnail snapshot up while `loading`; it reveals
   * the stage on `loaded` (once the full image has painted) or on `error` (so the retry UI
   * becomes visible), rather than giving up after a fixed timeout.
   */
  currentImageStatus: string;
  /** A swipe past the threshold or the escape gesture started closing; call `present` to refuse. */
  onDismissRequest: ((reason: ViewerDismissReason) => void) | undefined;
  onPresented: (() => void) | undefined;
  /** The exit finished and the presentation is gone; React can unmount the content. */
  onDismissed: (() => void) | undefined;
  /** Show, or reverse a running exit from where it is. */
  present(): void;
  /** Close with the flight back to `sourceView`, or reverse a running entrance. */
  dismiss(): void;
}
