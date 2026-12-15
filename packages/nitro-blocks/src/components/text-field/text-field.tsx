import { memo, useMemo, type ReactNode } from "react";
import { Text, View } from "nitro-ui-renderer";
import { useStableCallback } from "../../core";
import { impact } from "../../native/actions/haptics";
import { FieldChrome, useInsetFieldAppearance } from "../../native/editing/field-chrome";
import {
  descriptionStyle, errorStyle, fieldRow, fieldStack, labelStyle, type FieldSize, type FieldVariant,
} from "../../native/editing/field-styles";
import { FieldText } from "../../native/editing/field-text";
import { LineEditorView } from "../../native/editing/line-editor";
import type { NativeLineOptions } from "../../native/editing/line-editor-options";
import { useLineField, type LineFieldOptions } from "../../native/editing/use-line-field";
import { useShownText, useSpokenText, type ShowText } from "../../native/editing/use-text-editor";
import { hasIcon, Icon } from "../../native/icon";
import { Semantics } from "../../native/semantics";
import {
  createParts, usePartStyles, useShallowStable, type PartProps, type PartStyleResolver, type PartStyles,
} from "../../parts";
import { useTheme, type ResolvedThemeTokens } from "../../theme";
import { textFieldPartText, textFieldPrimitive, type TextFieldState } from "./primitive";

export type TextFieldPart = (typeof textFieldPrimitive.parts)[number];
export type TextFieldVariant = FieldVariant;
export type TextFieldSize = FieldSize;
type Styles = PartStyles<TextFieldPart, TextFieldVariant, TextFieldSize, TextFieldState>;
export type TextFieldProps = LineFieldOptions & {
  variant?: TextFieldVariant;
  size?: TextFieldSize;
  /** Adds a clear button with this localized name. */
  clearLabel?: string;
  styles?: Styles;
  children?: ReactNode;
};

const defaults: Styles = {
  root: fieldStack,
  label: labelStyle,
  editor: ({ tokens, ...context }) => {
    const row = fieldRow({ tokens, ...context });
    return { ...row, layout: { ...row.layout, paddingHorizontal: tokens.spacing.md } };
  },
  hint: descriptionStyle,
  error: errorStyle,
  clear: ({ tokens }) => ({
    layout: { width: 44, alignSelf: "stretch", alignItems: "center", justifyContent: "center" },
    text: { color: tokens.colors.muted, fontSize: 17 },
  }),
};

type Instance = Pick<ReturnType<typeof useLineField>, "bind" | "edit" | "submit" | "setFocused"> & {
  style: PartStyleResolver<TextFieldPart>;
  options: NativeLineOptions;
  rootText: Pick<LineFieldOptions, "label" | "hint" | "error">;
  tokens: ResolvedThemeTokens;
  size: TextFieldSize;
  empty: boolean;
  show: ShowText;
  clear(): void;
};
const parts = createParts<TextFieldPart, Instance>("TextField");

export function useTextFieldPart(props: PartProps<TextFieldPart>, defaultPart: TextFieldPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

const Root = memo(function Root(props: TextFieldProps) {
  const { tokens } = useTheme();
  const { hint, error, show } = useSpokenText(props);
  const { state, options, actions, bind, edit, submit, setFocused } = useLineField("TextField", { ...props, hint, error });
  const size = props.size ?? "md";
  const { style } = usePartStyles<TextFieldPart, TextFieldVariant, TextFieldSize, TextFieldState>(
    tokens, props.variant ?? "outline", size, state, defaults, props.styles, "textField",
  );
  const clear = useStableCallback(() => {
    const result = actions.clear("user");
    if (result === "accepted" || result === "requested") impact("light");
  });
  const rootText = useShallowStable({ label: props.label, hint: props.hint, error: props.error });
  const instance = useShallowStable({ style, options, rootText, tokens, size, empty: state.empty,
    show, clear, bind, edit, submit, setFocused });
  const { clearLabel } = props;
  const clearButton = useMemo(() => clearLabel ? <Clear label={clearLabel} /> : null, [clearLabel]);
  const root = style("root");
  return (
    <parts.Provider instance={instance}>
      <View layout={root.layout} style={root.style}>
        {props.children ?? (
          <>
            <Label />
            <Editor>{clearButton}</Editor>
            <Hint />
            <ErrorPart />
          </>
        )}
      </View>
    </parts.Provider>
  );
});

const Editor = memo(function Editor({ children, ...props }: PartProps<TextFieldPart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "editor");
  const { chrome, editor } = useInsetFieldAppearance(instance.style(part));
  const { options, tokens, size, bind, edit, submit, setFocused } = instance;
  return (
    <FieldChrome appearance={chrome} size={size}>
      <LineEditorView options={options} appearance={editor} placeholderColor={tokens.colors.fieldPlaceholder}
        bind={bind} edit={edit} submit={submit} setFocused={setFocused} />
      {children}
    </FieldChrome>
  );
});

const Clear = memo(function Clear({ label, children, ...props }:
  PartProps<TextFieldPart> & { label: string; children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "clear");
  if (instance.empty || instance.options.disabled) return null;
  const { layout, style, text } = instance.style(part);
  const color = text?.color ?? instance.tokens.colors.muted;
  return (
    <Semantics role="button" label={label} onActivate={instance.clear} layout={layout} style={style}>
      {children ?? (hasIcon("xmark.circle.fill")
        ? <Icon symbol="xmark.circle.fill" color={color} size={text?.fontSize} />
        : <Text {...text}>{"×"}</Text>)}
    </Semantics>
  );
});

type TextPartProps = PartProps<TextFieldPart> & { children?: string };

function FieldPartText({ name, children, ...props }: TextPartProps & { name: "label" | "hint" | "error" }) {
  const { instance, part } = parts.usePart(props, name);
  useShownText(instance.show, name === "label" ? undefined : name, children);
  const content = textFieldPartText(instance.rootText[name], children);
  return content ? <FieldText part={instance.style(part)}>{content}</FieldText> : null;
}

const Label = memo(function Label(props: TextPartProps) { return <FieldPartText {...props} name="label" />; });
const Hint = memo(function Hint(props: TextPartProps) { return <FieldPartText {...props} name="hint" />; });
const ErrorPart = memo(function ErrorPart(props: TextPartProps) { return <FieldPartText {...props} name="error" />; });

export const TextField = { Root, Label, Editor, Hint, Error: ErrorPart, Clear };
