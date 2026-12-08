import { defaultTokens } from "../../theme/tokens";
import { textScalingOf } from "../../theme/dynamic-type";
import { fieldChrome, type FieldSize, type FieldVariant } from "../../native/editing/field-styles";
import type { NativePartStyle, StyleContext } from "../../parts";
import type { TextAreaState } from "./primitive";

export function textAreaEditorStyle(context: StyleContext<FieldVariant, FieldSize, TextAreaState>) {
  const field = fieldChrome(context);
  const role = context.size === "sm" ? "subheadline" : "body";
  const text = textScalingOf(context.tokens)?.text ?? context.tokens.text;
  const lineHeight = text[role].lineHeight === defaultTokens.light.text[role].lineHeight
    ? undefined : field.text?.lineHeight;
  return {
    ...field,
    text: { ...field.text, lineHeight },
    layout: textAreaEditorLayout({
      ...field.layout,
      paddingVertical: context.tokens.spacing.sm,
    }),
  };
}

export function textAreaEditorLayout(layout: NativePartStyle["layout"]) {
  const minHeight = layout?.minHeight;
  return { ...layout, minHeight: typeof minHeight === "number" ? Math.max(44, minHeight) : minHeight ?? 44 };
}
