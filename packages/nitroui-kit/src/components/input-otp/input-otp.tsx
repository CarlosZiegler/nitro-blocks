import { memo, type ReactNode } from "react";
import { Text, View } from "nitro-ui-renderer";
import { fieldChrome, type FieldSize, type FieldVariant } from "../../native/editing/field-styles";
import { TextEditor } from "../../native/editing/text-editor";
import { Semantics } from "../../native/semantics";
import { createParts, usePartStyles, useShallowStable, type PartProps, type PartStyleResolver, type PartStyles } from "../../parts";
import { useTheme, type ResolvedThemeTokens } from "../../theme";
import { inputOTPPrimitive, type InputOTPState } from "./primitive";
import { useInputOTP, type CodeOptions } from "./use-input-otp";

export type InputOTPPart = (typeof inputOTPPrimitive.parts)[number];
export type InputOTPVariant = FieldVariant;
export type InputOTPSize = FieldSize;
type Styles = PartStyles<InputOTPPart, InputOTPVariant, InputOTPSize, InputOTPState>;
export type InputOTPProps = CodeOptions & {
  variant?: InputOTPVariant;
  size?: InputOTPSize;
  styles?: Styles;
  children?: ReactNode;
};

const defaults: Styles = {
  root: ({ tokens, size, state }) => ({
    layout: { minHeight: Math.max(44, tokens.control[size]), justifyContent: "center" },
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
  }),
  slots: ({ tokens }) => ({ layout: { flexDirection: "row", gap: tokens.spacing.xs } }),
  slot: (context) => {
    const chrome = fieldChrome({ ...context, state: { ...context.state, focused: context.state.active, disabled: false } });
    return {
      layout: { ...chrome.layout, paddingHorizontal: 0, flex: 1, maxWidth: context.tokens.control[context.size],
        alignItems: "center", justifyContent: "center" },
      style: chrome.style,
    };
  },
  digit: (context) => ({ text: fieldChrome(context).text }),
  caret: ({ tokens }) => ({
    layout: { position: "absolute", height: tokens.text.body.fontSize, width: 2, alignSelf: "center",
      top: "50%", right: tokens.spacing.xs, marginTop: -tokens.text.body.fontSize / 2 },
    style: { background: tokens.colors.focus, cornerRadius: 1 },
  }),
  editor: () => ({ layout: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0 } }),
};

type Instance = Pick<ReturnType<typeof useInputOTP>, "length" | "value" | "activeSlot"> & {
  style: PartStyleResolver<InputOTPPart>;
  styles?: Styles;
  state: InputOTPState;
  tokens: ResolvedThemeTokens;
  variant: InputOTPVariant;
  size: InputOTPSize;
};
const parts = createParts<InputOTPPart, Instance>("InputOTP");

export function useInputOTPPart(props: PartProps<InputOTPPart>, defaultPart: InputOTPPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

const Root = memo(function Root(props: InputOTPProps) {
  const tokens = useTheme().tokens;
  const variant = props.variant ?? "outline";
  const size = props.size ?? "md";
  const { value, length, activeSlot, state, bind, edit, submit, setFocused, setCaret } = useInputOTP(props);
  const { style, context } = usePartStyles<InputOTPPart, InputOTPVariant, InputOTPSize, InputOTPState>(
    tokens, variant, size, state, defaults, props.styles, "inputOtp",
  );
  const instance = useShallowStable({
    style, styles: props.styles, value, length, activeSlot, state: context.state, tokens, variant, size,
  });
  const root = style("root");
  const editor = style("editor");
  return (
    <parts.Provider instance={instance}>
      <View layout={root.layout} style={root.style}>
        {props.children ?? <Slots />}
        <TextEditor
          ref={bind}
          layout={editor.layout}
          style={editor.style}
          label={props.label}
          hint={props.hint}
          error={props.error}
          disabled={state.disabled}
          presentation="code"
          keyboard="number"
          contentType="one-time-code"
          autocapitalize="none"
          autocorrect={false}
          textColor="transparent"
          onEdit={edit}
          onSubmit={submit}
          onFocusChange={setFocused}
          onSelectionChange={setCaret}
        />
      </View>
    </parts.Provider>
  );
});

const Slots = memo(function Slots({ children, ...props }: PartProps<InputOTPPart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "slots");
  const { layout, style } = instance.style(part);
  return (
    <Semantics accessibilityHidden isUserInteractionEnabled={false} layout={layout} style={style}>
      {children ?? Array.from({ length: instance.length }, (_, index) => <Slot key={index} index={index} />)}
    </Semantics>
  );
});

const Slot = memo(function Slot({ index, ...props }: PartProps<InputOTPPart> & { index: number }) {
  const { instance, part } = parts.usePart(props, "slot");
  if (index < 0 || !Number.isInteger(index) || index >= instance.length) return null;
  return <SlotView part={part} tokens={instance.tokens} variant={instance.variant} size={instance.size}
    styles={instance.styles} state={instance.state} digit={instance.value[index]} active={instance.activeSlot === index} />;
});

const SlotView = memo(function SlotView({ part, tokens, variant, size, styles, state, digit, active }: {
  part: InputOTPPart; tokens: ResolvedThemeTokens; variant: InputOTPVariant; size: InputOTPSize;
  styles?: Styles; state: InputOTPState; digit?: string; active: boolean;
}) {
  const { style } = usePartStyles<InputOTPPart, InputOTPVariant, InputOTPSize, InputOTPState>(
    tokens, variant, size, { ...state, filled: digit !== undefined, active }, defaults, styles, "inputOtp",
  );
  const slot = style(part);
  const number = style("digit");
  const caret = style("caret");
  return (
    <Semantics accessibilityHidden isUserInteractionEnabled={false} layout={slot.layout} style={slot.style}>
      {digit ? <View layout={number.layout} style={number.style}><Text {...number.text}>{digit}</Text></View> : null}
      {active ? <View layout={caret.layout} style={caret.style} /> : null}
    </Semantics>
  );
});

export const InputOTP = { Root, Slots, Slot };
