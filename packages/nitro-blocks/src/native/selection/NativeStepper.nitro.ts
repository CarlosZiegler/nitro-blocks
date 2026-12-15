import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeStepper";

@iOS({ language: "swift", implementation: { className: "HybridNativeStepper" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeStepper" } })
export declare class NativeStepper extends View {
  public constructor();
  label: string;
  hint: string | undefined;
  disabled: boolean;
  minimumValue: number;
  maximumValue: number;
  stepValue: number;
  wraps: boolean;
  tintColor: number | undefined;
  onChange: ((increment: boolean) => void) | undefined;
  onAdjust: ((increment: boolean) => void) | undefined;
  setValue(value: number, description: string): void;
}
