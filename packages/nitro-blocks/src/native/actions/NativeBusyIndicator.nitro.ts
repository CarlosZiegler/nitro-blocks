import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeBusyIndicator";

@iOS({ language: "swift", implementation: { className: "HybridNativeBusyIndicator" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeBusyIndicator" } })
export declare class NativeBusyIndicator extends View {
  public constructor();
  color: number | undefined;
  diameter: number;
  animating: boolean;
}
