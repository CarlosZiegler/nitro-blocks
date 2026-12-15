import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeCollapsible";

/**
 * A clipping container whose height React sets to `0` when collapsed and to its content height
 * when expanded. When `expanded` changes and `duration` is above zero, the native view lays the
 * screen out again inside a platform animation, so the region and everything below it move
 * together without a JavaScript frame loop.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativeCollapsible" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeCollapsible" } })
export declare class NativeCollapsible extends View {
  public constructor();
  expanded: boolean;
  /** Seconds. Zero changes the height at once, e.g. when the person asked for reduced motion. */
  duration: number;
}
