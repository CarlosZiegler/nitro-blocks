import { Android } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeHorizontalScrollView";

/** Android's renderer ScrollView is vertical. Use the platform horizontal viewport on Android. */
@Android({ language: "kotlin", implementation: { className: "HybridNativeHorizontalScrollView" } })
export declare class NativeHorizontalScrollView extends View {
  public constructor();
  showsIndicator: boolean;
}
