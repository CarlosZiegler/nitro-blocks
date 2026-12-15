import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeSlider";

@iOS({ language: "swift", implementation: { className: "HybridNativeSlider" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeSlider" } })
export declare class NativeSlider extends View {
  public constructor();
  label: string;
  disabled: boolean;
  activeColor: number;
  inactiveColor: number;
  thumbColor: number | undefined;
  onStart: (() => void) | undefined;
  onChange: ((position: number, fromTouch: boolean) => void) | undefined;
  onEnd: ((completed: boolean) => void) | undefined;
  onAdjust: ((increment: boolean) => void) | undefined;
  setValue(position: number, description: string): void;
}
