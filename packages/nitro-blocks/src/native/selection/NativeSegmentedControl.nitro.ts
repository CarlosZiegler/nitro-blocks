import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeSegmentedControl";

export interface NativeSegment {
  key: string;
  label: string;
  iosSymbol: string | undefined;
  androidDrawable: string | undefined;
  iconColor: number | undefined;
  iconSize: number | undefined;
  disabled: boolean;
}

@iOS({ language: "swift", implementation: { className: "HybridNativeSegmentedControl" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeSegmentedControl" } })
export declare class NativeSegmentedControl extends View {
  public constructor();
  label: string;
  disabled: boolean;
  segments: NativeSegment[];
  textColor: number;
  selectedColor: number;
  fontSize: number;
  fontAsset: string | undefined;
  fontWeight: string | undefined;
  onSelect: ((key: string) => void) | undefined;
  setValue(value: string | undefined): void;
}
