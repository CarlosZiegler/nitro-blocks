import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeTextAreaEditor";

@iOS({ language: "swift", implementation: { className: "HybridNativeTextAreaEditor" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeTextAreaEditor" } })
export declare class NativeTextAreaEditor extends View {
  public constructor();
  label: string;
  hint: string | undefined;
  error: string | undefined;
  placeholder: string | undefined;
  disabled: boolean;
  autocapitalize: string;
  autocorrect: boolean;
  maxLength: number | undefined;
  minRows: number;
  maxRows: number;
  textColor: number | undefined;
  placeholderColor: number | undefined;
  fontSize: number;
  lineHeight: number | undefined;
  fontAsset: string | undefined;
  fontWeight: string | undefined;
  onEdit: ((text: string) => void) | undefined;
  onLayoutInvalidated: (() => void) | undefined;
  onFocusChange: ((focused: boolean) => void) | undefined;
  setValue(value: string): void;
  focus(): boolean;
  blur(): boolean;
}
