import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeTextEditor";

@iOS({ language: "swift", implementation: { className: "HybridNativeTextEditor" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeTextEditor" } })
export declare class NativeTextEditor extends View {
  public constructor();
  label: string;
  presentation: string | undefined;
  onSelectionChange: ((start: number) => void) | undefined;
  hint: string | undefined;
  error: string | undefined;
  placeholder: string | undefined;
  disabled: boolean;
  keyboard: string;
  contentType: string | undefined;
  autocapitalize: string;
  autocorrect: boolean;
  returnKey: string;
  maxLength: number | undefined;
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
