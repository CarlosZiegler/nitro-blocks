import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeColorWell";

@iOS({ language: "swift", implementation: { className: "HybridNativeColorWell" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeColorWell" } })
export declare class NativeColorWell extends View {
  public constructor();
  label: string;
  title: string | undefined;
  hint: string | undefined;
  disabled: boolean;
  supportsAlpha: boolean;
  onChange: ((hex: string) => void) | undefined;
  setValue(hex: string): void;
}
