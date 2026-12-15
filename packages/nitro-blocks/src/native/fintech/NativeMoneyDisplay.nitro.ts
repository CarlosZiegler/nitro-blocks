import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeMoneyDisplay";

export interface MoneyDisplayContent {
  text: string;
  fractionStart: number;
  fractionEnd: number;
  label: string;
  color: number;
  danger: boolean;
}

@iOS({ language: "swift", implementation: { className: "HybridNativeMoneyDisplay" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeMoneyDisplay" } })
export declare class NativeMoneyDisplay extends View {
  public constructor();
  content: MoneyDisplayContent | undefined;
  reducedMotion: boolean;
  duration: number;
  compact: boolean;
}
