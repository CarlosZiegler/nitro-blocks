import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeShimmerView";

@iOS({ language: "swift", implementation: { className: "HybridNativeShimmerView" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeShimmerView" } })
export declare class NativeShimmerView extends View {
  public constructor();
  animating: boolean;
  highlightColor: number | undefined;
  /** Seconds of one sweep, from `motion.duration.shimmerCycle`. */
  cycleDuration: number;
}
