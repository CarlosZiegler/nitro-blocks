import { memo, type ReactNode } from "react";
import { Text } from "nitro-ui-renderer";
import { FieldChrome } from "../../native/editing/field-chrome";
import { fieldRow, type FieldSize, type FieldVariant } from "../../native/editing/field-styles";
import { LineEditorView } from "../../native/editing/line-editor";
import type { NativeLineOptions } from "../../native/editing/line-editor-options";
import { useLineField, type LineFieldOptions } from "../../native/editing/use-line-field";
import { Semantics } from "../../native/semantics";
import { createParts, usePartStyles, useShallowStable, type PartProps, type PartStyleResolver, type PartStyles } from "../../parts";
import { useTheme, textStyle } from "../../theme";
import { inputGroupPrimitive, type InputGroupState } from "./primitive";

export type InputGroupPart = (typeof inputGroupPrimitive.parts)[number];
export type InputGroupVariant = FieldVariant;
export type InputGroupSize = FieldSize;
type Styles = PartStyles<InputGroupPart, InputGroupVariant, InputGroupSize, InputGroupState>;
export type InputGroupProps = LineFieldOptions & {
  variant?: InputGroupVariant;
  size?: InputGroupSize;
  styles?: Styles;
  children?: ReactNode;
};
export type InputGroupAdornmentProps = PartProps<InputGroupPart> & {
  children: ReactNode;
  /** A decorative adornment is hidden from assistive technology. */
  decorative?: boolean;
};

const defaults: Styles = {
  root: fieldRow,
  input: ({ tokens, size }) => ({
    layout: { flex: 1, alignSelf: "stretch", paddingHorizontal: tokens.spacing.md },
    text: textStyle(tokens, size === "sm" ? "subheadline" : "body", tokens.colors.fieldForeground),
  }),
  prefix: ({ tokens }) => ({
    layout: { paddingLeft: tokens.spacing.md, justifyContent: "center" },
    text: textStyle(tokens, "subheadline", tokens.colors.muted),
  }),
  suffix: ({ tokens }) => ({
    layout: { paddingRight: tokens.spacing.md, justifyContent: "center" },
    text: textStyle(tokens, "subheadline", tokens.colors.muted),
  }),
};

const parts = createParts<InputGroupPart, {
  style: PartStyleResolver<InputGroupPart>;
  placeholderColor: string;
  options: NativeLineOptions;
  bind: ReturnType<typeof useLineField>["bind"];
  edit: ReturnType<typeof useLineField>["edit"];
  submit: ReturnType<typeof useLineField>["submit"];
  setFocused: ReturnType<typeof useLineField>["setFocused"];
}>("InputGroup");

export function useInputGroupPart(props: PartProps<InputGroupPart>, defaultPart: InputGroupPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

const Root = memo(function Root(props: InputGroupProps) {
  const { tokens } = useTheme();
  const { state, options, bind, edit, submit, setFocused } = useLineField("InputGroup", props);
  const size = props.size ?? "md";
  const { style } = usePartStyles<InputGroupPart, InputGroupVariant, InputGroupSize, InputGroupState>(
    tokens, props.variant ?? "outline", size, state, defaults, props.styles, "inputGroup",
  );
  const instance = useShallowStable({
    style, options, bind, edit, submit, setFocused, placeholderColor: tokens.colors.fieldPlaceholder,
  });
  return (
    <parts.Provider instance={instance}>
      <FieldChrome appearance={style("root")} size={size}>{props.children ?? defaultInput}</FieldChrome>
    </parts.Provider>
  );
});

const InputPart = memo(function InputPart(props: PartProps<InputGroupPart>) {
  const { instance, part } = parts.usePart(props, "input");
  const { options, placeholderColor, bind, edit, submit, setFocused } = instance;
  return <LineEditorView options={options} placeholderColor={placeholderColor} appearance={instance.style(part)}
    bind={bind} edit={edit} submit={submit} setFocused={setFocused} />;
});

const defaultInput = <InputPart />;

function Adornment({ name, children, decorative = typeof children === "string", ...props }:
  InputGroupAdornmentProps & { name: "prefix" | "suffix" }) {
  const { instance, part } = parts.usePart(props, name);
  const { layout, style, text } = instance.style(part);
  return (
    <Semantics accessibilityHidden={decorative || instance.options.disabled}
      isUserInteractionEnabled={!instance.options.disabled} layout={layout} style={style}>
      {typeof children === "string" ? <Text {...text}>{children}</Text> : children}
    </Semantics>
  );
}

const Prefix = memo(function Prefix(props: InputGroupAdornmentProps) { return <Adornment name="prefix" {...props} />; });
const Suffix = memo(function Suffix(props: InputGroupAdornmentProps) { return <Adornment name="suffix" {...props} />; });

export const InputGroup = { Root, Prefix, Input: InputPart, Suffix };
