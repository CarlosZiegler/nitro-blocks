import { memo, useCallback, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { Platform } from "nitro-ui-core";
import { Text, View, type SharedViewProps } from "nitro-ui-renderer";
import { action, noArgs, useAgentControl } from "../../agent";
import { useStableCallback, type Controller, type ValueOptions } from "../../core";
import { selectionChanged } from "../../native/actions/haptics";
import { Semantics } from "../../native/semantics";
import { minTouchTarget } from "../../native/semantics/touch-target";
import type { NativeSwitch } from "../../native/selection/NativeSwitch.nitro";
import { mixSelectionColors } from "../../native/selection/color";
import { SwitchHost } from "../../native/selection/switch-host";
import { useNativeValue } from "../../native/selection/use-native-value";
import {
  createParts,
  usePartStyles,
  type PartProps,
  type PartStyleResolver,
  type PartStyles,
  type StyleContext,
} from "../../parts";
import { textStyle, useTheme, type ColorTokens, type Scheme } from "../../theme";
import {
  createSwitchModel,
  switchPrimitive,
  type SwitchActions,
  type SwitchColor,
  type SwitchState,
  type SwitchValue,
} from "./primitive";

export type { SwitchColor } from "./primitive";

export type SwitchPart = (typeof switchPrimitive.parts)[number];
export type SwitchSize = "system";
export type SwitchVariant = "standard" | "tonal";
type SwitchStyles = PartStyles<SwitchPart, SwitchVariant, SwitchSize, SwitchState>;
type SwitchStyleContext = StyleContext<SwitchVariant, SwitchSize, SwitchState>;

export type SwitchProps = Pick<SharedViewProps, "layout"> &
  Omit<ValueOptions<SwitchValue>, "onValueCommit"> & {
    label: string;
    hint?: string;
    variant?: SwitchVariant;
    size?: SwitchSize;
    color?: SwitchColor;
    styles?: SwitchStyles;
    api?: Controller<SwitchActions>;
    agentId?: string;
    children?: ReactNode;
  };

type Instance = {
  context: SwitchStyleContext;
  style: PartStyleResolver<SwitchPart>;
  label: string;
  hint?: string;
  scheme: Scheme;
  bind(view: NativeSwitch | null): void;
  setByUser(value: boolean): void;
  /** A tap on the label or hint: flips the switch once, like a tap on the control. */
  toggleByUser(): void;
};

const parts = createParts<SwitchPart, Instance>("Switch");

function intentForeground(colors: ColorTokens, color: SwitchColor): string {
  switch (color) {
    case "success":
      return colors.successForeground;
    case "danger":
      return colors.dangerForeground;
    default:
      return colors.accentForeground;
  }
}

const defaults: SwitchStyles = {
  root: ({ tokens }) => ({
    layout: { flexDirection: "row", alignItems: "center", gap: tokens.spacing.sm },
  }),
  control: ({ tokens, state }) => ({
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
  }),
  label: ({ tokens, state }) => ({
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
    text: { ...textStyle(tokens, "callout", tokens.colors.foreground), fontWeight: "semibold" },
  }),
  hint: ({ tokens, state }) => ({
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
    text: textStyle(tokens, "footnote", tokens.colors.muted),
  }),
};

export function useSwitchPart(props: PartProps<SwitchPart>, defaultPart: SwitchPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function acceptsChecked(input: unknown): input is SwitchValue {
  return typeof input === "boolean";
}

function Root(props: SwitchProps) {
  const { tokens, scheme } = useTheme();
  const native = useRef<NativeSwitch | null>(null);
  const { model, settle, localValue } = useNativeValue(props, createSwitchModel, (value) =>
    native.current?.setValue(value),
  );
  const bind = useCallback(
    (view: NativeSwitch | null) => {
      native.current = view;
      view?.setValue(model.get());
    },
    [model],
  );
  useLayoutEffect(() => props.api?.attach(model.actions), [props.api, model]);

  const setByUser = useStableCallback((next: boolean) => {
    model.actions.setChecked(next, "user");
  });
  // The OS plays its own feedback when the finger moves the switch, not when the text is tapped.
  const toggleByUser = useStableCallback(() => {
    const status = model.actions.toggle("user");
    if (status === "accepted" || status === "requested") selectionChanged();
  });

  const variant = props.variant ?? "standard";
  const size = props.size ?? "system";
  const color = props.color ?? "accent";
  const checked = props.value ?? localValue;
  const disabled = props.disabled ?? false;
  const state: SwitchState = { disabled, checked, color };

  const agentActions = useMemo(
    () => ({
      setChecked: action(acceptsChecked, (next, source) =>
        settle(model.actions.setChecked(next, source), next),
      ),
      toggle: action(noArgs, (_, source) => {
        const next = model.get() !== true;
        return settle(model.actions.toggle(source), next);
      }),
    }),
    [model, settle],
  );

  useAgentControl(props.agentId, {
    component: "Switch",
    role: "switch",
    name: props.label,
    value: checked,
    state,
    actions: agentActions,
  });

  const { context, style } = usePartStyles<SwitchPart, SwitchVariant, SwitchSize, SwitchState>(
    tokens,
    variant,
    size,
    state,
    defaults,
    props.styles, "switch",
  );

  const instance = useMemo<Instance>(
    () => ({
      context,
      style,
      label: props.label,
      hint: props.hint,
      scheme,
      bind,
      setByUser,
      toggleByUser,
    }),
    [context, style, props.label, props.hint, scheme, bind, setByUser, toggleByUser],
  );
  const root = style("root");

  return (
    <parts.Provider instance={instance}>
      <View layout={{ ...root.layout, ...props.layout }} style={root.style}>
        {props.children ?? (
          <>
            <TextColumn>
              <Label />
              <Hint />
            </TextColumn>
            <Control />
          </>
        )}
      </View>
    </parts.Provider>
  );
}

const Control = memo(function Control(props: PartProps<SwitchPart>) {
  const { instance, part } = parts.usePart(props, "control");
  const control = instance.style(part);
  const {
    tokens: { colors },
    variant,
    state,
  } = instance.context;
  const { reducedMotion } = useTheme();
  const intentFill = colors[state.color];
  const intentOnFill = intentForeground(colors, state.color);
  // UIKit keeps its white thumb in iOS 26. The tonal track must contrast with either thumb.
  const tonalTrack =
    instance.scheme === "dark" ? mixSelectionColors(intentOnFill, intentFill, 0.45) : intentFill;

  return (
    <SwitchHost
      ref={instance.bind}
      label={instance.label}
      hint={instance.hint}
      disabled={state.disabled}
      layout={control.layout}
      style={control.style}
      activeColor={control.text?.color ?? (variant === "tonal" ? tonalTrack : intentFill)}
      inactiveColor={Platform.OS === "android" ? colors.default : undefined}
      thumbColor={variant === "tonal" && state.checked ? intentOnFill : undefined}
      animated={!reducedMotion}
      onChange={instance.setByUser}
    />
  );
});

type TextPartProps = PartProps<SwitchPart> & { children?: string };

const TextPart = memo(function TextPart({
  name,
  children,
  ...props
}: TextPartProps & { name: "label" | "hint" }) {
  const { instance, part } = parts.usePart(props, name);
  const content = children ?? instance[name];
  if (!content) return null;
  const { text, layout, style } = instance.style(part);
  // A label without a hint is the row's whole text, so it takes the full touch target.
  const target =
    name === "label" && !instance.hint
      ? { minHeight: minTouchTarget(Platform.OS), justifyContent: "center" as const, ...layout }
      : layout;
  // The native switch carries the name, hint and state. Text it already speaks stays hidden from
  // assistive technology, and a tap on it toggles the switch without a second element to focus.
  const hidden = name === "label" || Boolean(instance.hint);
  return (
    <Semantics
      accessibilityHidden={hidden}
      layout={target}
      style={style}
      disabled={instance.context.state.disabled}
      onActivate={hidden ? instance.toggleByUser : undefined}
    >
      <Text {...text}>{content}</Text>
    </Semantics>
  );
});

/** The default anatomy's text stack: its free space toggles the switch too. */
function TextColumn({ children }: { children: ReactNode }) {
  const { instance } = parts.usePart({}, "root");
  const { tokens, state } = instance.context;
  return (
    <Semantics
      accessibilityHidden
      disabled={state.disabled}
      onActivate={instance.toggleByUser}
      layout={{
        flex: 1,
        gap: tokens.spacing.xxs,
        minHeight: minTouchTarget(Platform.OS),
        justifyContent: "center",
      }}
    >
      {children}
    </Semantics>
  );
}

function Label(props: TextPartProps) {
  return <TextPart {...props} name="label" />;
}
function Hint(props: TextPartProps) {
  return <TextPart {...props} name="hint" />;
}

export const Switch = { Root, Label, Control, Hint };
