import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeSecureEditor";

@iOS({ language: "swift", implementation: { className: "HybridNativeSecureEditor" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeSecureEditor" } })
export declare class NativeSecureEditor extends View {
  public constructor();
  label: string;
  hint: string | undefined;
  error: string | undefined;
  placeholder: string | undefined;
  disabled: boolean;
  passwordKind: string;
  passwordRules: string | undefined;
  textColor: number | undefined;
  placeholderColor: number | undefined;
  fontSize: number;
  fontAsset: string | undefined;
  fontWeight: string | undefined;
  onEdit: ((text: string) => void) | undefined;
  onSubmit: (() => void) | undefined;
  onFocusChange: ((focused: boolean) => void) | undefined;
  setValue(value: string): void;
  focus(): boolean;
  blur(): boolean;
}
