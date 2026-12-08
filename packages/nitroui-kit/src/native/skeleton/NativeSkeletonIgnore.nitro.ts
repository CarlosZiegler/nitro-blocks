import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeSkeletonIgnore";

@iOS({ language: "swift", implementation: { className: "HybridNativeSkeletonIgnore" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeSkeletonIgnore" } })
export declare class NativeSkeletonIgnore extends View {
  public constructor();
}
