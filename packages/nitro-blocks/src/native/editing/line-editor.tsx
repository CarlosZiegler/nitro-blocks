import { memo } from "react";
import type { NativePartStyle } from "../../parts";
import type { NativeLineOptions } from "./line-editor-options";
import { TextEditor } from "./text-editor";
import type { LineEditor } from "./use-line-field";
import { hostFontSize } from "../../theme/dynamic-type";

type EditorProps = Pick<LineEditor, "bind" | "edit" | "submit" | "setFocused"> & {
  options: NativeLineOptions;
  appearance: NativePartStyle;
  placeholderColor: string;
  search?: boolean;
};

export const LineEditorView = memo(function LineEditorView({
  options: { label, hint, error, disabled, placeholder, keyboard, contentType, autocapitalize,
    autocorrect, returnKey, maxLength },
  appearance, placeholderColor, bind, edit, submit, setFocused, search,
}: EditorProps) {
  return (
    <TextEditor
      ref={bind}
      label={label}
      hint={hint}
      error={error}
      placeholder={placeholder}
      disabled={disabled ?? false}
      keyboard={keyboard}
      contentType={contentType}
      autocapitalize={autocapitalize}
      autocorrect={autocorrect}
      returnKey={returnKey}
      maxLength={maxLength}
      presentation={search ? "search" : undefined}
      layout={appearance.layout}
      style={appearance.style}
      textColor={appearance.text?.color}
      fontAsset={appearance.text?.font}
      fontWeight={appearance.text?.fontWeight}
      fontSize={hostFontSize(appearance.text)}
      placeholderColor={placeholderColor}
      onEdit={edit}
      onSubmit={submit}
      onFocusChange={setFocused}
    />
  );
});
