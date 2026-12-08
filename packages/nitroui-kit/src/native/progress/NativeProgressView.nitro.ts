import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeProgressView";

@iOS({ language: "swift", implementation: { className: "HybridNativeProgressView" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeProgressView" } })
export declare class NativeProgressView extends View {
  public constructor();
  mode: string;
  progress: number;
  size: string;
  animating: boolean;
  label: string;
  valueText: string | undefined;
  busyLabel: string | undefined;
  trackColor: number | undefined;
  indicatorColor: number | undefined;
}
