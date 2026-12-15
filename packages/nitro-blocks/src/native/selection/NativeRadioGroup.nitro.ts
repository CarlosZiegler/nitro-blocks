import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeRadioGroup";

export interface RadioChoice {
  key: string;
  label: string;
  disabled: boolean;
  textColor: number;
  indicatorColor: number;
  fontSize: number;
  fontAsset?: string;
  fontWeight?: string;
  targetSize: number;
  background: number | undefined;
  borderColor: number | undefined;
  borderWidth: number | undefined;
  cornerRadius: number | undefined;
  opacity: number | undefined;
}

@iOS({ language: "swift", implementation: { className: "HybridNativeRadioGroup" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeRadioGroup" } })
export declare class NativeRadioGroup extends View {
  public constructor();
  label: string;
  hint: string | undefined;
  disabled: boolean;
  horizontal: boolean;
  options: RadioChoice[];
  onSelect: ((key: string) => void) | undefined;
  setValue(value: string | undefined): void;
}
