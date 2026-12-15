import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeGaugeView";

@iOS({ language: "swift", implementation: { className: "HybridNativeGaugeView" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeGaugeView" } })
export declare class NativeGaugeView extends View {
  public constructor();
  progress: number;
  size: string;
  animating: boolean;
  label: string;
  valueText: string;
  trackColor: number | undefined;
  indicatorColor: number | undefined;
}
