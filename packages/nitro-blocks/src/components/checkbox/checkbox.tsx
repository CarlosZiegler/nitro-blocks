import {
  isValidElement,
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { Platform } from "nitro-ui-core";
import { Text, View, type SharedViewProps } from "nitro-ui-renderer";
import { action, noArgs, useAgentControl } from "../../agent";
import { useStableCallback, type Controller, type ValueOptions } from "../../core";
import { selectionChanged } from "../../native/actions/haptics";
import { minTouchTarget } from "../../native/semantics/touch-target";
import { Semantics } from "../../native/semantics";
import type { NativeCheckbox } from "../../native/selection/NativeCheckbox.nitro";
import { CheckboxHost } from "../../native/selection/checkbox-host";
import { useNativeValue } from "../../native/selection/use-native-value";
import {
  createParts,
  usePartStyles,
  type PartProps,
  type PartStyleResolver,
  type PartStyles,
  type StyleContext,
} from "../../parts";
import { textStyle, useTheme } from "../../theme";
import {
  checkboxPrimitive,
  createCheckboxModel,
  type CheckboxActions,
  type CheckboxColor,
  type CheckboxState,
  type CheckboxValue,
  type CheckboxVariant,
} from "./primitive";

export type { CheckboxColor, CheckboxVariant } from "./primitive";

export type CheckboxPart = (typeof checkboxPrimitive.parts)[number];
export type CheckboxSize = "sm" | "md" | "lg";
type CheckboxStyles = PartStyles<CheckboxPart, CheckboxVariant, CheckboxSize, CheckboxState>;
type CheckboxStyleContext = StyleContext<CheckboxVariant, CheckboxSize, CheckboxState>;

export type CheckboxProps = Pick<SharedViewProps, "layout"> &
  Omit<ValueOptions<CheckboxValue>, "onValueCommit"> & {
    label: string;
    hint?: string;
    /** Localized accessibility value for the mixed state on iOS. */
    mixedLabel?: string;
    variant?: CheckboxVariant;
    size?: CheckboxSize;
    color?: CheckboxColor;
    styles?: CheckboxStyles;
    api?: Controller<CheckboxActions>;
    agentId?: string;
    children?: ReactNode;
  };

type Instance = {
  context: CheckboxStyleContext;
  style: PartStyleResolver<CheckboxPart>;
  label: string;
  hint?: string;
  mixedLabel?: string;
  bind(view: NativeCheckbox | null): void;
  toggleByUser(): void;
};

const parts = createParts<CheckboxPart, Instance>("Checkbox");

const controlMetrics = {
  sm: { box: 44, symbol: 20 },
  md: { box: 48, symbol: 24 },
  lg: { box: 52, symbol: 28 },
};

const defaults: CheckboxStyles = {
  root: ({ tokens }) => ({
    layout: { flexDirection: "row", alignItems: "center", gap: tokens.spacing.sm },
  }),
  control: ({ tokens, size, state }) => ({
    layout: { width: controlMetrics[size].box, minHeight: controlMetrics[size].box },
    text: { color: tokens.colors[state.color] },
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
  }),
  indicator: ({ size }) => ({
    text: { fontSize: controlMetrics[size].symbol },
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

export function useCheckboxPart(props: PartProps<CheckboxPart>, defaultPart: CheckboxPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function acceptsChecked(input: unknown): input is CheckboxValue {
  return typeof input === "boolean" || input === "mixed";
}

function Root(props: CheckboxProps) {
  const { tokens } = useTheme();
  const native = useRef<NativeCheckbox | null>(null);
  const { model, settle, localValue } = useNativeValue(props, createCheckboxModel, (value) =>
    native.current?.setValue(String(value)),
  );
  const bind = useCallback(
    (view: NativeCheckbox | null) => {
      native.current = view;
      view?.setValue(String(model.get()));
    },
    [model],
  );
  useLayoutEffect(() => props.api?.attach(model.actions), [props.api, model]);

  const toggleByUser = useStableCallback(() => {
    const status = model.actions.toggle("user");
    if (status === "accepted" || status === "requested") selectionChanged();
  });

  const variant = props.variant ?? "binary";
  const size = props.size ?? "md";
  const color = props.color ?? "accent";
  const checked = props.value ?? localValue;
  const disabled = props.disabled ?? false;
  const state: CheckboxState = { disabled, checked, color };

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
    component: "Checkbox",
    role: "checkbox",
    name: props.label,
    value: checked,
    state,
    actions: agentActions,
  });

  const { context, style } = usePartStyles<CheckboxPart, CheckboxVariant, CheckboxSize, CheckboxState>(
    tokens,
    variant,
    size,
    state,
    defaults,
    props.styles, "checkbox",
  );

  const instance = useMemo<Instance>(
    () => ({
      context,
      style,
      label: props.label,
      hint: props.hint,
      mixedLabel: props.mixedLabel,
      bind,
      toggleByUser,
    }),
    [context, style, props.label, props.hint, props.mixedLabel, bind, toggleByUser],
  );
  const root = style("root");

  return (
    <parts.Provider instance={instance}>
      <View layout={{ ...root.layout, ...props.layout }} style={root.style}>
        {props.children ?? (
          <>
            <Control />
            <TextColumn>
              <Label />
              <Hint />
            </TextColumn>
          </>
        )}
      </View>
    </parts.Provider>
  );
}

const Control = memo(function Control({
  children,
  ...props
}: PartProps<CheckboxPart> & { children?: ReactNode }) {
  const { instance, part } = parts.usePart(props, "control");
  const control = instance.style(part);
  const indicatorPart =
    isValidElement<PartProps<CheckboxPart>>(children) && children.type === Indicator
      ? children.props.part
      : undefined;
  const indicator = instance.style(indicatorPart ?? "indicator");
  const activeColor = indicator.text?.color ?? control.text?.color;

  return (
    <CheckboxHost
      ref={instance.bind}
      label={instance.label}
      hint={instance.hint}
      disabled={instance.context.state.disabled}
      layout={control.layout}
      style={control.style}
      activeColor={activeColor}
      inactiveColor={control.style?.borderColor ?? instance.context.tokens.colors.muted}
      symbolSize={indicator.text?.fontSize ?? 24}
      mixedLabel={instance.mixedLabel}
      onChange={instance.toggleByUser}
    />
  );
});

function Indicator(_props: PartProps<CheckboxPart>) {
  return null;
}

type TextPartProps = PartProps<CheckboxPart> & { children?: string };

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
  // The native checkbox carries the name, hint and state. Text it already speaks stays hidden
  // from assistive technology, and a tap on it toggles the box without a second focus stop.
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

/** The default anatomy's text stack: its free space toggles the checkbox too. */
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

export const Checkbox = { Root, Control, Indicator, Label, Hint };
