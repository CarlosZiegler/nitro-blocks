import { memo, type ReactNode } from "react";
import { FieldChrome } from "../../native/editing/field-chrome";
import { fieldRow, type FieldSize, type FieldVariant } from "../../native/editing/field-styles";
import { LineEditorView } from "../../native/editing/line-editor";
import type { NativeLineOptions } from "../../native/editing/line-editor-options";
import { useLineField, type LineFieldOptions } from "../../native/editing/use-line-field";
import { createParts, usePartStyles, useShallowStable, type PartProps, type PartStyleResolver, type PartStyles } from "../../parts";
import { useTheme, textStyle } from "../../theme";
import { inputPrimitive, type InputState } from "./primitive";

export type InputPart = (typeof inputPrimitive.parts)[number];
export type InputVariant = FieldVariant;
export type InputSize = FieldSize;
type Styles = PartStyles<InputPart, InputVariant, InputSize, InputState>;
export type InputProps = LineFieldOptions & {
  variant?: InputVariant;
  size?: InputSize;
  styles?: Styles;
  children?: ReactNode;
};

const defaults: Styles = {
  root: fieldRow,
  editor: ({ tokens, size }) => ({
    layout: { flex: 1, alignSelf: "stretch", paddingHorizontal: tokens.spacing.md },
    text: textStyle(tokens, size === "sm" ? "subheadline" : "body", tokens.colors.fieldForeground),
  }),
};

const parts = createParts<InputPart, {
  style: PartStyleResolver<InputPart>;
  placeholderColor: string;
  options: NativeLineOptions;
  bind: ReturnType<typeof useLineField>["bind"];
  edit: ReturnType<typeof useLineField>["edit"];
  submit: ReturnType<typeof useLineField>["submit"];
  setFocused: ReturnType<typeof useLineField>["setFocused"];
}>("Input");

export function useInputPart(props: PartProps<InputPart>, defaultPart: InputPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

const Root = memo(function Root(props: InputProps) {
  const { tokens } = useTheme();
  const { state, options, bind, edit, submit, setFocused } = useLineField("Input", props);
  const size = props.size ?? "md";
  const { style } = usePartStyles<InputPart, InputVariant, InputSize, InputState>(
    tokens, props.variant ?? "outline", size, state, defaults, props.styles, "input",
  );
  const instance = useShallowStable({
    style, options, bind, edit, submit, setFocused, placeholderColor: tokens.colors.fieldPlaceholder,
  });
  return (
    <parts.Provider instance={instance}>
      <FieldChrome appearance={style("root")} size={size}>{props.children ?? defaultEditor}</FieldChrome>
    </parts.Provider>
  );
});

const Editor = memo(function Editor(props: PartProps<InputPart>) {
  const { instance, part } = parts.usePart(props, "editor");
  const { options, placeholderColor, bind, edit, submit, setFocused } = instance;
  return <LineEditorView options={options} placeholderColor={placeholderColor} appearance={instance.style(part)}
    bind={bind} edit={edit} submit={submit} setFocused={setFocused} />;
});

const defaultEditor = <Editor />;

export const Input = { Root, Editor };
