import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeScrollShadow";

/** The axis whose edges fade. */
export type ScrollShadowOrientation = "vertical" | "horizontal";
/** `auto` fades only the edges that can still scroll. */
export type ScrollShadowVisibility = "auto" | "always" | "never";

/**
 * Wraps one NitroUI ScrollView and fades its edges with a gradient mask. The native view observes
 * the scroll position itself, so scrolling never calls into JavaScript.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativeScrollShadow" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeScrollShadow" } })
export declare class NativeScrollShadow extends View {
  public constructor();
  /** Length of each fade, in points. */
  size: number;
  orientation: ScrollShadowOrientation;
  visibility: ScrollShadowVisibility;
}
