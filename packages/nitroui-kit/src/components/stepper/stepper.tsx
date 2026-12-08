import { memo, useCallback, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { Platform } from "nitro-ui-core";
import { Text, View, type SharedViewProps } from "nitro-ui-renderer";
import { action, noArgs, useAgentControl } from "../../agent";
import { useStableCallback, type Controller } from "../../core";
import { selectionChanged } from "../../native/actions/haptics";
import { Semantics } from "../../native/semantics";
import type { NativeStepper } from "../../native/selection/NativeStepper.nitro";
import { StepperHost } from "../../native/selection/stepper-host";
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
  clampStepperValue,
  createStepperModel,
  getStepperRange,
  stepperPrimitive,
  type StepperActions,
  type StepperOptions,
  type StepperSize,
  type StepperState,
  type StepperVariant,
} from "./primitive";

export type { StepperSize, StepperVariant } from "./primitive";
export type StepperPart = (typeof stepperPrimitive.parts)[number];
type StepperStyles = PartStyles<StepperPart, StepperVariant, StepperSize, StepperState>;
type StepperContext = StyleContext<StepperVariant, StepperSize, StepperState>;

export type StepperProps = Pick<SharedViewProps, "layout"> &
  StepperOptions & {
    label: string;
    hint?: string;
    variant?: StepperVariant;
    size?: StepperSize;
    formatValue?(value: number): string;
    /** Accessible name for the composed minus button on Android. */
    decrementLabel?: string;
    /** Accessible name for the composed plus button on Android. */
    incrementLabel?: string;
    styles?: StepperStyles;
    api?: Controller<StepperActions>;
    agentId?: string;
    children?: ReactNode;
  };

type Instance = {
  context: StepperContext;
  style: PartStyleResolver<StepperPart>;
  label: string;
  hint?: string;
  formatted: string;
  decrementLabel: string;
  incrementLabel: string;
  bind(view: NativeStepper | null): void;
  stepByTouch(increment: boolean): void;
  adjustByUser(increment: boolean): void;
  activate(increment: boolean, fromTouch: boolean): void;
};

const parts = createParts<StepperPart, Instance>("Stepper");

const sizeMetrics: Record<StepperSize, { minHeight: number; button: number; valueFont: number }> = {
  sm: { minHeight: 44, button: 44, valueFont: 15 },
  md: { minHeight: 48, button: 44, valueFont: 17 },
  lg: { minHeight: 56, button: 48, valueFont: 20 },
};

const defaults: StepperStyles = {
  root: ({ tokens, variant, size }) => ({
    layout: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.md,
      minHeight: sizeMetrics[size].minHeight,
      paddingHorizontal: variant === "outlined" ? tokens.spacing.md : 0,
      paddingVertical: variant === "outlined" ? tokens.spacing.sm : 0,
      borderWidth: variant === "outlined" ? 1 : 0,
    },
    style:
      variant === "outlined"
        ? {
            background: tokens.colors.surface,
            borderColor: tokens.colors.border,
            cornerRadius: tokens.radius.control,
            cornerCurve: "continuous",
          }
        : undefined,
  }),
  label: ({ tokens, state }) => ({
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
    text: { ...textStyle(tokens, "callout", tokens.colors.foreground), fontWeight: "semibold" },
  }),
  hint: ({ tokens, state }) => ({
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
    text: textStyle(tokens, "footnote", tokens.colors.muted),
  }),
  value: ({ tokens, size, state }) => ({
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
    text: {
      color: tokens.colors.foreground,
      fontSize: sizeMetrics[size].valueFont,
      fontWeight: "semibold",
    },
  }),
  control: ({ tokens, state }) => ({
    text: { color: tokens.colors.accent },
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
  }),
};

export function useStepperPart(props: PartProps<StepperPart>, defaultPart: StepperPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root(props: StepperProps) {
  const { tokens } = useTheme();
  const native = useRef<NativeStepper | null>(null);
  const range = getStepperRange(props);
  const formatValue = props.formatValue ?? String;

  const writeValue = useCallback(
    (view: NativeStepper | null, value: number) => {
      view?.setValue(value, formatValue(value));
    },
    [formatValue],
  );

  const { model, settle, localValue } = useNativeValue(props, createStepperModel, (value) => {
    writeValue(native.current, value);
  });
  const bind = useCallback(
    (view: NativeStepper | null) => {
      native.current = view;
      writeValue(view, model.get());
    },
    [model, writeValue],
  );
  useLayoutEffect(() => props.api?.attach(model.actions), [props.api, model]);

  const activate = useStableCallback((increment: boolean, fromTouch: boolean) => {
    const previous = model.get();
    const { status, next } = model.step(increment ? 1 : -1, "user");
    if (fromTouch && (status === "accepted" || status === "requested") && next !== previous) {
      selectionChanged();
    }
  });
  const stepByTouch = useCallback((increment: boolean) => activate(increment, true), [activate]);
  const adjustByUser = useCallback((increment: boolean) => activate(increment, false), [activate]);

  const variant = props.variant ?? "default";
  const size = props.size ?? "md";
  const wraps = props.wraps ?? false;
  const disabled = props.disabled ?? false;
  const value = clampStepperValue(props.value ?? localValue, range);
  const formatted = formatValue(value);
  const state: StepperState = {
    ...range,
    disabled,
    wraps,
    value,
    canIncrement: !disabled && (wraps || value < range.max),
    canDecrement: !disabled && (wraps || value > range.min),
  };

  const agentActions = useMemo(
    () => ({
      setValue: action(
        (input): input is number => typeof input === "number" && Number.isFinite(input),
        (input, source) => {
          const { status, next } = model.set(input, source);
          return settle(status, next);
        },
      ),
      increment: action(noArgs, (_, source) => {
        const { status, next } = model.step(1, source);
        return settle(status, next);
      }),
      decrement: action(noArgs, (_, source) => {
        const { status, next } = model.step(-1, source);
        return settle(status, next);
      }),
    }),
    [model, settle],
  );

  useAgentControl(props.agentId, {
    component: "Stepper",
    role: "spinbutton",
    name: props.label,
    value,
    text: formatted,
    range,
    state: { disabled },
    actions: agentActions,
  });

  const { context, style } = usePartStyles<StepperPart, StepperVariant, StepperSize, StepperState>(
    tokens,
    variant,
    size,
    state,
    defaults,
    props.styles, "stepper",
  );

  const instance = useMemo<Instance>(
    () => ({
      context,
      style,
      label: props.label,
      hint: props.hint,
      formatted,
      decrementLabel: props.decrementLabel ?? `Decrease ${props.label}`,
      incrementLabel: props.incrementLabel ?? `Increase ${props.label}`,
      bind,
      stepByTouch,
      adjustByUser,
      activate,
    }),
    [
      context,
      style,
      props.label,
      props.hint,
      formatted,
      props.decrementLabel,
      props.incrementLabel,
      bind,
      stepByTouch,
      adjustByUser,
      activate,
    ],
  );
  const root = style("root");

  return (
    <parts.Provider instance={instance}>
      <View layout={{ ...root.layout, ...props.layout }} style={root.style}>
        {props.children ?? (
          <>
            <View layout={{ flex: 1, gap: tokens.spacing.xxs }}>
              <Label />
              <Hint />
            </View>
            <View layout={{ flexDirection: "row", alignItems: "center", gap: tokens.spacing.md }}>
              <Value />
              <Control />
            </View>
          </>
        )}
      </View>
    </parts.Provider>
  );
}

const Control = memo(function Control(props: PartProps<StepperPart>) {
  const { instance, part } = parts.usePart(props, "control");
  const control = instance.style(part);
  const { tokens, size, state } = instance.context;
  const decrement = useStableCallback((fromTouch: boolean) => instance.activate(false, fromTouch));
  const increment = useStableCallback((fromTouch: boolean) => instance.activate(true, fromTouch));

  if (Platform.OS === "ios") {
    return (
      <StepperHost
        ref={instance.bind}
        label={instance.label}
        hint={instance.hint}
        disabled={state.disabled}
        minimumValue={state.min}
        maximumValue={state.max}
        stepValue={state.step}
        wraps={state.wraps}
        tintColor={control.text?.color ?? tokens.colors.accent}
        layout={control.layout}
        style={control.style}
        onChange={instance.stepByTouch}
        onAdjust={instance.adjustByUser}
      />
    );
  }

  const buttonSize = sizeMetrics[size].button;
  const buttonStyle = {
    background: tokens.colors.default,
    cornerRadius: tokens.radius.control,
    cornerCurve: "continuous" as const,
  };
  return (
    <View
      layout={{ flexDirection: "row", alignItems: "center", gap: tokens.spacing.xs, ...control.layout }}
      style={control.style}
    >
      <Semantics
        role="button"
        label={instance.decrementLabel}
        value={instance.formatted}
        hint={instance.hint}
        disabled={!state.canDecrement}
        onActivateWithOrigin={decrement}
        layout={{ width: buttonSize, height: buttonSize, alignItems: "center", justifyContent: "center" }}
        style={{ ...buttonStyle, opacity: state.canDecrement ? 1 : tokens.opacity.disabled }}
      >
        <Text color={tokens.colors.defaultForeground} fontSize={20} fontWeight="semibold">
          {"−"}
        </Text>
      </Semantics>
      <Semantics
        role="button"
        label={instance.incrementLabel}
        value={instance.formatted}
        hint={instance.hint}
        disabled={!state.canIncrement}
        onActivateWithOrigin={increment}
        layout={{ width: buttonSize, height: buttonSize, alignItems: "center", justifyContent: "center" }}
        style={{ ...buttonStyle, opacity: state.canIncrement ? 1 : tokens.opacity.disabled }}
      >
        <Text color={tokens.colors.defaultForeground} fontSize={20} fontWeight="semibold">
          {"+"}
        </Text>
      </Semantics>
    </View>
  );
});

type TextPartProps = PartProps<StepperPart> & { children?: string };

const StepperText = memo(function StepperText({
  name,
  children,
  ...props
}: TextPartProps & { name: "label" | "hint" | "value" }) {
  const { instance, part } = parts.usePart(props, name);
  const content =
    children ?? (name === "value" ? instance.formatted : instance[name]);
  if (!content) return null;
  const { text, layout, style } = instance.style(part);
  return (
    <Semantics accessibilityHidden layout={layout} style={style}>
      <Text {...text}>{content}</Text>
    </Semantics>
  );
});

function Label(props: TextPartProps) {
  return <StepperText {...props} name="label" />;
}
function Hint(props: TextPartProps) {
  return <StepperText {...props} name="hint" />;
}
function Value(props: TextPartProps) {
  return <StepperText {...props} name="value" />;
}

export const Stepper = { Root, Label, Hint, Value, Control };
