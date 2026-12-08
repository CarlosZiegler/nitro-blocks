import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeCheckbox";

@iOS({ language: "swift", implementation: { className: "HybridNativeCheckbox" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeCheckbox" } })
export declare class NativeCheckbox extends View {
  public constructor();
  label: string;
  hint: string | undefined;
  disabled: boolean;
  activeColor: number | undefined;
  inactiveColor: number | undefined;
  symbolSize: number;
  mixedLabel: string;
  onChange: (() => void) | undefined;
  setValue(value: string): void;
}
