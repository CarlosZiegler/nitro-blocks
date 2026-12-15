import type { TextCapitalization, TextContentType, TextKeyboard, TextReturnKey } from "./text-editor";
import type { TextOptions } from "./text-model";

export type LineEditorOptions = TextOptions & {
  label: string;
  hint?: string;
  error?: string;
  invalid?: boolean;
  placeholder?: string;
  keyboard?: TextKeyboard;
  contentType?: TextContentType;
  autocapitalize?: TextCapitalization;
  autocorrect?: boolean;
  returnKey?: TextReturnKey;
};

/** Options passed to the native host. The model owns the value and edit policy. */
export type NativeLineOptions = Pick<LineEditorOptions,
  "label" | "hint" | "error" | "disabled" | "placeholder" | "keyboard" | "contentType" | "autocapitalize" |
  "autocorrect" | "returnKey" | "maxLength">;

export function nativeLineOptions({
  label, hint, error, disabled, placeholder, keyboard, contentType, autocapitalize,
  autocorrect, returnKey, maxLength,
}: LineEditorOptions): NativeLineOptions {
  return {
    label, hint, error, disabled, placeholder, keyboard, contentType, autocapitalize,
    autocorrect, returnKey, maxLength,
  };
}
