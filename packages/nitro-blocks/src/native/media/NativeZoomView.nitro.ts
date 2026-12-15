import { Android, iOS } from "nitro-core";
import type { Image, View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeZoomView";

/**
 * One zoomable image. iOS zooms with `UIScrollView` (pinch, double tap to a point, pan with
 * bounds and rubber band); Android runs its own scale, pan and fling physics. At the fitted scale
 * a horizontal drag belongs to the pager around it and a vertical one to the viewer's dismiss.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativeZoomView" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeZoomView" } })
export declare class NativeZoomView extends View {
  public constructor();
  image: Image | undefined;
  /** Largest zoom relative to the fitted image. */
  maxZoom: number;
  /** Zoom a double tap goes to, centered on the tap. */
  doubleTapZoom: number;
  reducedMotion: boolean;
  springDuration: number;
  springDamping: number;
  /** The image's description, read by VoiceOver and TalkBack. */
  accessibilityText: string;
  zoomInLabel: string;
  zoomOutLabel: string;
  /** A pinch, a double tap or an assistive action finished at this zoom (1 is fitted). */
  onZoomChange: ((scale: number) => void) | undefined;
  /** A single tap that was not the start of a double tap. */
  onSingleTap: (() => void) | undefined;
  resetZoom(animated: boolean): void;
}
