import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeAutoSkeleton";

@iOS({ language: "swift", implementation: { className: "HybridNativeAutoSkeleton" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeAutoSkeleton" } })
export declare class NativeAutoSkeleton extends View {
  public constructor();
  loading: boolean;
  animating: boolean;
  /** True draws the highlight sweep. False breathes the bone opacity. */
  shimmer: boolean;
  /** Seconds of one breath or sweep, from `motion.duration.shimmerCycle`. */
  cycleDuration: number;
  boneColor: number;
  highlightColor: number | undefined;
}
