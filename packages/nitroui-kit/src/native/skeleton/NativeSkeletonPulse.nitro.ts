import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeSkeletonPulse";

@iOS({ language: "swift", implementation: { className: "HybridNativeSkeletonPulse" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeSkeletonPulse" } })
export declare class NativeSkeletonPulse extends View {
  public constructor();
  animating: boolean;
  /** Seconds of one full breath, from `motion.duration.shimmerCycle`. */
  cycleDuration: number;
}
