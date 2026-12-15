import { memo, useLayoutEffect, useMemo, type ReactNode } from "react";
import { View } from "nitro-ui-renderer";
import { action, noArgs, useAgentControl } from "../../agent";
import { useStableCallback, type Controller } from "../../core";
import { FieldChrome, useInsetFieldAppearance } from "../../native/editing/field-chrome";
import { descriptionStyle, errorStyle, fieldRow, fieldStack, labelStyle,
  type FieldSize, type FieldVariant } from "../../native/editing/field-styles";
import { FieldText } from "../../native/editing/field-text";
import type { NativeSecureEditor } from "../../native/editing/NativeSecureEditor.nitro";
import { SecureEditor } from "../../native/editing/secure-editor";
import type { TextOptions } from "../../native/editing/text-model";
import {
  useShownText,
  useSpokenText,
  useTextEditor,
  type ShowText,
} from "../../native/editing/use-text-editor";
import {
  createParts,
  usePartStyles,
  useShallowStable,
  type PartProps,
  type PartStyles,
  type PartStyleResolver,
  type StyleContext,
} from "../../parts";
import { useTheme } from "../../theme";
import { secureFieldPrimitive, type SecureFieldActions, type SecureFieldState } from "./primitive";
import { hostFontSize } from "../../theme/dynamic-type";

export type SecureFieldPart = (typeof secureFieldPrimitive.parts)[number];
export type SecureFieldVariant = FieldVariant;
export type SecureFieldSize = FieldSize;
export type SecureFieldPasswordKind = "current-password" | "new-password";
type SecureStyles = PartStyles<
  SecureFieldPart,
  SecureFieldVariant,
  SecureFieldSize,
  SecureFieldState
>;
type SecureStyleContext = StyleContext<SecureFieldVariant, SecureFieldSize, SecureFieldState>;

export type SecureFieldProps = Omit<TextOptions, "maxLength"> & {
  /** The visible label and the name assistive technology and the agent use for the editor. */
  label: string;
  hint?: string;
  /** Spoken with the editor and announced when it appears. Never put the secret in it. */
  error?: string;
  placeholder?: string;
  invalid?: boolean;
  variant?: SecureFieldVariant;
  /** A saved password, or a new one the OS can suggest and save. */
  passwordKind?: SecureFieldPasswordKind;
  size?: SecureFieldSize;
  /** An Apple password-rules descriptor for a suggested new password, such as `minlength: 12;`. */
  passwordRules?: string;
  styles?: SecureStyles;
  api?: Controller<SecureFieldActions>;
  agentId?: string;
  children?: ReactNode;
};

type FieldInstance = {
  context: SecureStyleContext;
  props: Pick<SecureFieldProps, "label" | "hint" | "error" | "placeholder" | "passwordKind" | "passwordRules">;
  style: PartStyleResolver<SecureFieldPart>;
  edit(next: string): void;
  submit(): void;
  /** The hint and error the editor speaks: a part's own text, else the root's prop. */
  spoken: { hint?: string; error?: string };
  show: ShowText;
  bind(view: NativeSecureEditor | null): void;
  setFocused(focused: boolean): void;
};
const parts = createParts<SecureFieldPart, FieldInstance>("SecureField");
const defaults: SecureStyles = {
  root: fieldStack,
  label: labelStyle,
  editor: (context) => {
    const row = fieldRow(context);
    return { ...row, layout: { ...row.layout, paddingHorizontal: context.tokens.spacing.md } };
  },
  hint: descriptionStyle,
  error: errorStyle,
};

export function useSecureFieldPart(
  props: PartProps<SecureFieldPart>,
  defaultPart: SecureFieldPart,
) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

const Root = memo(function Root(props: SecureFieldProps) {
  const { tokens } = useTheme();
  const { hint, error, show } = useSpokenText(props);
  const { model, bind, focused, setFocused } = useTextEditor({ ...props, error }, false, false);
  const controller = useMemo<SecureFieldActions>(
    () => ({ focus: model.actions.focus, blur: model.actions.blur }),
    [model],
  );
  useLayoutEffect(() => props.api?.attach(controller), [props.api, controller]);
  const focus = useMemo(
    () => action(noArgs, (_, source) => controller.focus(source)),
    [controller],
  );
  const state = { disabled: props.disabled ?? false, invalid: Boolean(error || props.invalid), focused };
  // The registry redacts a secret control. It gets no value, text or editing action to redact.
  useAgentControl(props.agentId, {
    component: "SecureField",
    role: "textbox",
    name: props.label,
    secret: true,
    state: { disabled: state.disabled },
    actions: { focus },
  });

  const { context, style } = usePartStyles<SecureFieldPart, SecureFieldVariant, SecureFieldSize, SecureFieldState>(
    tokens, props.variant ?? "outline", props.size ?? "md", state, defaults, props.styles, "secureField",
  );
  const edit = useStableCallback((next: string) => { model.actions.setValue(next, "user"); });
  const submit = useStableCallback(() => {
    if (model.actions.submit("user") === "unavailable") model.actions.blur("user");
  });
  const spoken = useShallowStable({ hint, error });
  const { label, placeholder, passwordKind, passwordRules } = props;
  const editorProps = useShallowStable({ label, hint: props.hint, error: props.error, placeholder, passwordKind, passwordRules });
  const instance = useShallowStable({ context, style, props: editorProps, spoken, show, bind, setFocused, edit, submit });
  const root = style("root");

  return (
    <parts.Provider instance={instance}>
      <View layout={root.layout} style={root.style}>
        {props.children ?? (
          <>
            <Label />
            <Editor />
            <Hint />
            <ErrorPart />
          </>
        )}
      </View>
    </parts.Provider>
  );
});

const Editor = memo(function Editor(props: PartProps<SecureFieldPart>) {
  const { instance, part } = parts.usePart(props, "editor");
  const { chrome, editor } = useInsetFieldAppearance(instance.style(part));
  const field = instance.props;
  return (
    <FieldChrome appearance={chrome} size={instance.context.size}>
      <SecureEditor
        ref={instance.bind}
        label={field.label}
        hint={instance.spoken.hint}
        error={instance.spoken.error}
        placeholder={field.placeholder}
        disabled={instance.context.state.disabled}
        passwordKind={field.passwordKind ?? "current-password"}
        passwordRules={field.passwordRules}
        layout={editor.layout}
        textColor={editor.text?.color}
        fontAsset={editor.text?.font}
        fontWeight={editor.text?.fontWeight}
        fontSize={hostFontSize(editor.text)}
        placeholderColor={instance.context.tokens.colors.fieldPlaceholder}
        onEdit={instance.edit}
        onSubmit={instance.submit}
        onFocusChange={instance.setFocused}
      />
    </FieldChrome>
  );
});

type TextPartProps = PartProps<SecureFieldPart> & { children?: string };

function FieldPartText({
  name,
  children,
  ...props
}: TextPartProps & { name: "label" | "hint" | "error" }) {
  const { instance, part } = parts.usePart(props, name);
  // The label prop stays the spoken name. A hint or error with its own text is spoken as shown.
  useShownText(instance.show, name === "label" ? undefined : name, children);
  const content = children ?? instance.props[name];
  return content ? <FieldText part={instance.style(part)}>{content}</FieldText> : null;
}
const Label = memo(function Label(props: TextPartProps) {
  return <FieldPartText {...props} name="label" />;
});
const Hint = memo(function Hint(props: TextPartProps) {
  return <FieldPartText {...props} name="hint" />;
});
const ErrorPart = memo(function ErrorPart(props: TextPartProps) {
  return <FieldPartText {...props} name="error" />;
});

export const SecureField = { Root, Label, Editor, Hint, Error: ErrorPart };
