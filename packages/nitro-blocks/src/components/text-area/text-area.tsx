import { memo, useEffect, useLayoutEffect, useMemo, useReducer, useRef, type ReactNode } from "react";
import { View } from "nitro-ui-renderer";
import { action, noArgs, useAgentControl } from "../../agent";
import { useStableCallback, type Controller } from "../../core";
import { descriptionStyle, errorStyle, fieldStack, labelStyle,
  type FieldSize, type FieldVariant } from "../../native/editing/field-styles";
import { FieldText } from "../../native/editing/field-text";
import type { NativeTextAreaEditor } from "../../native/editing/NativeTextAreaEditor.nitro";
import { TextAreaEditor } from "../../native/editing/text-area-editor";
import type { TextCapitalization } from "../../native/editing/text-editor";
import type { TextOptions } from "../../native/editing/text-model";
import {
  useShownText,
  useSpokenText,
  useTextEditor,
  type ShowText,
} from "../../native/editing/use-text-editor";
import { announce } from "../../native/semantics";
import {
  createParts,
  usePartStyles,
  useShallowStable,
  type PartProps,
  type PartStyles,
  type PartStyleResolver,
  type StyleContext,
} from "../../parts";
import { textStyle, useTheme } from "../../theme";
import {
  counterText,
  limitAnnouncement,
  spokenCounter,
  textAreaPrimitive,
  textAreaRows,
  type TextAreaActions,
  type TextAreaState,
  type TextAreaResize,
} from "./primitive";
import { textAreaEditorLayout, textAreaEditorStyle } from "./styles";
import { hostFontSize, hostLineHeight } from "../../theme/dynamic-type";

export type TextAreaPart = (typeof textAreaPrimitive.parts)[number];
export type TextAreaSize = FieldSize;
export type TextAreaVariant = FieldVariant;
type AreaStyles = PartStyles<TextAreaPart, TextAreaVariant, TextAreaSize, TextAreaState>;
type AreaStyleContext = StyleContext<TextAreaVariant, TextAreaSize, TextAreaState>;

export type TextAreaProps = Omit<TextOptions, "onSubmit"> & {
  /** The visible label and the name assistive technology and the agent use for the editor. */
  label: string;
  hint?: string;
  error?: string;
  placeholder?: string;
  invalid?: boolean;
  variant?: TextAreaVariant;
  /** `fixed` keeps `minRows`. `growing` follows the text up to `maxRows`, then scrolls. */
  resize?: TextAreaResize;
  size?: TextAreaSize;
  minRows?: number;
  /** Where a growing area stops and scrolls. 0 removes the limit. */
  maxRows?: number;
  autocapitalize?: TextCapitalization;
  autocorrect?: boolean;
  /** The spoken form of the count, such as “12 of 280 characters”. Without it the editor speaks the count as shown. */
  counterLabel?: (count: number, maxLength: number | undefined) => string;
  styles?: AreaStyles;
  api?: Controller<TextAreaActions>;
  agentId?: string;
  children?: ReactNode;
};

type AreaInstance = {
  context: AreaStyleContext;
  style: PartStyleResolver<TextAreaPart>;
  props: Pick<TextAreaProps, "label" | "hint" | "error" | "placeholder" | "autocapitalize" | "autocorrect" |
    "maxLength" | "resize" | "minRows" | "maxRows">;
  count: number;
  /** The hint and error the editor speaks: a part's own text, else the root's prop. */
  spoken: { hint?: string; error?: string };
  spokenCount: string | undefined;
  show: ShowText;
  edit(value: string): void;
  bind(view: NativeTextAreaEditor | null): void;
  setFocused(focused: boolean): void;
};

const parts = createParts<TextAreaPart, AreaInstance>("TextArea");
const defaults: AreaStyles = {
  root: fieldStack,
  label: labelStyle,
  editor: textAreaEditorStyle,
  hint: descriptionStyle,
  error: errorStyle,
  counter: ({ tokens, state }) => ({
    layout: { alignSelf: "flex-end" },
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
    text: textStyle(tokens, "footnote", state.full ? tokens.colors.foreground : tokens.colors.muted),
  }),
};

export function useTextAreaPart(props: PartProps<TextAreaPart>, defaultPart: TextAreaPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function isText(input: unknown): input is string {
  return typeof input === "string";
}

const Root = memo(function Root(props: TextAreaProps) {
  const { tokens } = useTheme();
  const { hint, error, counter, show } = useSpokenText(props);
  const { model, value, bind, settle, focused, setFocused } = useTextEditor(
    { ...props, error },
    true,
  );
  const controller = useMemo<TextAreaActions>(
    () => ({
      focus: model.actions.focus,
      blur: model.actions.blur,
      setValue: model.actions.setValue,
      clear: model.actions.clear,
    }),
    [model],
  );
  useLayoutEffect(() => props.api?.attach(controller), [props.api, controller]);

  const count = value.length;
  const full = props.maxLength !== undefined && count >= props.maxLength;
  const state = {
    disabled: props.disabled ?? false,
    invalid: Boolean(error || props.invalid),
    focused,
    empty: count === 0,
    full,
  };
  const spokenCount = spokenCounter(count, props.maxLength, props.counterLabel, counter);
  const wasFull = useRef(full);
  useEffect(() => {
    const message = limitAnnouncement(wasFull.current, full, spokenCount);
    wasFull.current = full;
    if (message) announce(message);
  }, [full, spokenCount]);

  const actions = useMemo(
    () => ({
      focus: action(noArgs, (_, source) => controller.focus(source)),
      setValue: action(isText, (next, source) => settle(controller.setValue(next, source), next)),
      clear: action(noArgs, (_, source) => settle(controller.clear(source), "")),
    }),
    [controller, settle],
  );
  useAgentControl(props.agentId, {
    component: "TextArea",
    role: "textbox",
    name: props.label,
    value,
    text: error ?? hint,
    state: { disabled: state.disabled },
    actions,
  });

  const { context, style } = usePartStyles<TextAreaPart, TextAreaVariant, TextAreaSize, TextAreaState>(
    tokens, props.variant ?? "outline", props.size ?? "md", state, defaults, props.styles, "textArea",
  );
  const spoken = useShallowStable({ hint, error });
  const edit = useStableCallback((next: string) => { controller.setValue(next, "user"); });
  const { label, placeholder, autocapitalize, autocorrect, maxLength, resize, minRows, maxRows } = props;
  const editorProps = useShallowStable({
    label, hint: props.hint, error: props.error, placeholder, autocapitalize, autocorrect, maxLength, resize, minRows, maxRows,
  });
  const instance = useShallowStable({ context, style, props: editorProps, count, spoken, spokenCount, show, edit, bind, setFocused });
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
            {props.maxLength === undefined ? null : <Counter />}
          </>
        )}
      </View>
    </parts.Provider>
  );
});

const Editor = memo(function Editor(props: PartProps<TextAreaPart>) {
  const { instance, part } = parts.usePart(props, "editor");
  const { layout, style, text } = instance.style(part);
  const [layoutRevision, invalidateLayout] = useReducer((revision: number) => revision + 1, 0);
  // NitroUI solves dirty nodes on host commits. Native changes to intrinsic size need a commit
  // even when the owner and the layout props have stayed the same.
  const editorLayout = useMemo(() => textAreaEditorLayout(layout), [layout, layoutRevision]);
  const area = instance.props;
  const rows = textAreaRows(area.resize ?? "fixed", area.minRows, area.maxRows);
  return (
    <TextAreaEditor
      ref={instance.bind}
      label={area.label}
      hint={[instance.spoken.hint, instance.spokenCount].filter(Boolean).join(" ") || undefined}
      error={instance.spoken.error}
      placeholder={area.placeholder}
      disabled={instance.context.state.disabled}
      autocapitalize={area.autocapitalize}
      autocorrect={area.autocorrect}
      maxLength={area.maxLength}
      minRows={rows.minRows}
      maxRows={rows.maxRows}
      layout={editorLayout}
      style={style}
      textColor={text?.color}
      fontAsset={text?.font}
      fontWeight={text?.fontWeight}
      fontSize={hostFontSize(text)}
      lineHeight={hostLineHeight(text)}
      placeholderColor={instance.context.tokens.colors.fieldPlaceholder}
      onEdit={instance.edit}
      onLayoutInvalidated={invalidateLayout}
      onFocusChange={instance.setFocused}
    />
  );
});

type TextPartProps = PartProps<TextAreaPart> & { children?: string };

function AreaText({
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
  return <AreaText {...props} name="label" />;
});
const Hint = memo(function Hint(props: TextPartProps) {
  return <AreaText {...props} name="hint" />;
});
const ErrorPart = memo(function ErrorPart(props: TextPartProps) {
  return <AreaText {...props} name="error" />;
});

/** The visible character count. The editor speaks the localized `counterLabel`, else this text. */
const Counter = memo(function Counter({ children, ...props }: TextPartProps) {
  const { instance, part } = parts.usePart(props, "counter");
  const { maxLength } = instance.props;
  const content = children ?? counterText(instance.count, maxLength);
  useShownText(instance.show, "counter", maxLength === undefined ? content : children);
  return <FieldText part={instance.style(part)}>{content}</FieldText>;
});

export const TextArea = { Root, Label, Editor, Hint, Error: ErrorPart, Counter };
