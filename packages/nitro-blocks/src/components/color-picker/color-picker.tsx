import { memo, useCallback, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { Platform } from "nitro-ui-core";
import { Text, View, type SharedViewProps } from "nitro-ui-renderer";
import { action, useAgentControl } from "../../agent";
import { useStableCallback, type Controller } from "../../core";
import { selectionChanged } from "../../native/actions/haptics";
import { Semantics } from "../../native/semantics";
import type { NativeColorWell } from "../../native/selection/NativeColorWell.nitro";
import { ColorWellHost } from "../../native/selection/color-well-host";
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
  colorPickerPrimitive,
  createColorPickerModel,
  fallbackColor,
  isValidHexColor,
  normalizeHexColor,
  sameHexColor,
  type ColorPickerActions,
  type ColorPickerOptions,
  type ColorPickerSize,
  type ColorPickerState,
  type ColorPickerVariant,
  type ColorSwatch,
} from "./primitive";

export type { ColorPickerSize, ColorPickerVariant, ColorSwatch } from "./primitive";
export type ColorPickerPart = (typeof colorPickerPrimitive.parts)[number];
type ColorPickerStyles = PartStyles<
  ColorPickerPart,
  ColorPickerVariant,
  ColorPickerSize,
  ColorPickerState
>;
type ColorPickerContext = StyleContext<ColorPickerVariant, ColorPickerSize, ColorPickerState>;

export type ColorPickerProps = Pick<SharedViewProps, "layout"> &
  ColorPickerOptions & {
    label: string;
    /** Optional title shown in the iOS system color picker sheet. Defaults to `label`. */
    title?: string;
    hint?: string;
    variant?: ColorPickerVariant;
    size?: ColorPickerSize;
    styles?: ColorPickerStyles;
    api?: Controller<ColorPickerActions>;
    agentId?: string;
    children?: ReactNode;
  };

type Instance = {
  context: ColorPickerContext;
  style: PartStyleResolver<ColorPickerPart>;
  label: string;
  title?: string;
  hint?: string;
  swatches: readonly ColorSwatch[];
  bind(view: NativeColorWell | null): void;
  selectByUser(hex: string): void;
};

const parts = createParts<ColorPickerPart, Instance>("ColorPicker");

const swatchMetrics: Record<ColorPickerSize, { target: number; circle: number; ring: number }> = {
  sm: { target: 44, circle: 28, ring: 36 },
  md: { target: 44, circle: 32, ring: 40 },
  lg: { target: 48, circle: 38, ring: 46 },
};

const defaults: ColorPickerStyles = {
  root: ({ tokens, variant }) => ({
    layout: {
      gap: tokens.spacing.sm,
      padding: variant === "outlined" ? tokens.spacing.md : 0,
      borderWidth: variant === "outlined" ? 1 : 0,
    },
    style:
      variant === "outlined"
        ? {
            background: tokens.colors.surface,
            borderColor: tokens.colors.border,
            cornerRadius: tokens.radius.card,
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
  value: ({ tokens, state }) => ({
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
    text: textStyle(tokens, "footnote", tokens.colors.muted),
  }),
  well: ({ tokens, state }) => ({
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
  }),
  swatches: ({ tokens }) => ({
    layout: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: tokens.spacing.xs,
    },
  }),
  swatch: ({ tokens, size, state }) => ({
    layout: {
      width: swatchMetrics[size].target,
      height: swatchMetrics[size].target,
      alignItems: "center",
      justifyContent: "center",
    },
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
  }),
};

export function useColorPickerPart(
  props: PartProps<ColorPickerPart>,
  defaultPart: ColorPickerPart,
) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root(props: ColorPickerProps) {
  const { tokens } = useTheme();
  const native = useRef<NativeColorWell | null>(null);
  const { model, settle, localValue } = useNativeValue(props, createColorPickerModel, (hex) => {
    native.current?.setValue(hex);
  });
  const bind = useCallback(
    (view: NativeColorWell | null) => {
      native.current = view;
      view?.setValue(model.get());
    },
    [model],
  );
  useLayoutEffect(() => props.api?.attach(model.actions), [props.api, model]);

  const supportsAlpha = props.supportsAlpha ?? false;
  const selectByUser = useStableCallback((hex: string) => {
    const previous = model.get();
    const { status, next } = model.set(hex, "user");
    if (
      (status === "accepted" || status === "requested") &&
      !sameHexColor(previous, next, supportsAlpha)
    ) {
      selectionChanged();
    }
  });

  const variant = props.variant ?? "default";
  const size = props.size ?? "md";
  const disabled = props.disabled ?? false;
  const swatches = props.swatches ?? [];
  const value = normalizeHexColor(props.value ?? localValue, supportsAlpha) ?? fallbackColor(props);
  const state: ColorPickerState = { disabled, value, supportsAlpha };

  const agentActions = useMemo(
    () => ({
      setColor: action(isValidHexColor, (hex, source) => {
        const { status, next } = model.set(hex, source);
        return settle(status, next);
      }),
    }),
    [model, settle],
  );

  const agentOptions = useMemo(
    () =>
      swatches
        .filter((swatch) => !swatch.disabled)
        .map((swatch) => ({
          key: normalizeHexColor(swatch.value, supportsAlpha) ?? swatch.value,
          name: swatch.label,
        })),
    [swatches, supportsAlpha],
  );

  useAgentControl(props.agentId, {
    component: "ColorPicker",
    role: "radiogroup",
    name: props.label,
    value,
    state: { disabled },
    options: agentOptions.length > 0 ? agentOptions : undefined,
    actions: agentActions,
  });

  const { context, style } = usePartStyles<
    ColorPickerPart,
    ColorPickerVariant,
    ColorPickerSize,
    ColorPickerState
  >(tokens, variant, size, state, defaults, props.styles, "colorPicker");

  const instance = useMemo<Instance>(
    () => ({
      context,
      style,
      label: props.label,
      title: props.title,
      hint: props.hint,
      swatches,
      bind,
      selectByUser,
    }),
    [context, style, props.label, props.title, props.hint, swatches, bind, selectByUser],
  );
  const root = style("root");

  return (
    <parts.Provider instance={instance}>
      <View layout={{ ...root.layout, ...props.layout }} style={root.style}>
        {props.children ?? (
          <>
            <View layout={{ flexDirection: "row", alignItems: "center", gap: tokens.spacing.sm }}>
              <View layout={{ flex: 1, gap: tokens.spacing.xxs }}>
                <Label />
                <Hint />
              </View>
              <View layout={{ flexDirection: "row", alignItems: "center", gap: tokens.spacing.sm }}>
                <Value />
                <Well />
              </View>
            </View>
            {swatches.length > 0 ? <Swatches /> : null}
          </>
        )}
      </View>
    </parts.Provider>
  );
}

const Well = memo(function Well(props: PartProps<ColorPickerPart>) {
  const { instance, part } = parts.usePart(props, "well");
  if (Platform.OS !== "ios") return null;
  const well = instance.style(part);
  const { state } = instance.context;
  return (
    <ColorWellHost
      ref={instance.bind}
      label={instance.label}
      title={instance.title ?? instance.label}
      hint={instance.hint}
      disabled={state.disabled}
      supportsAlpha={state.supportsAlpha}
      layout={well.layout}
      style={well.style}
      onChange={instance.selectByUser}
    />
  );
});

export type ColorPickerSwatchesProps = PartProps<ColorPickerPart> & {
  swatches?: readonly ColorSwatch[];
};

const Swatches = memo(function Swatches({
  swatches: overrideSwatches,
  ...props
}: ColorPickerSwatchesProps) {
  const { instance, part } = parts.usePart(props, "swatches");
  const list = overrideSwatches ?? instance.swatches;
  if (list.length === 0) return null;
  const grid = instance.style(part);
  const swatchSlot = instance.style("swatch");
  const { tokens, size, state } = instance.context;
  const dims = swatchMetrics[size];

  return (
    <Semantics
      role="group"
      label={instance.label}
      // iOS speaks the hint on the color well; elsewhere the swatch group is the only control.
      hint={Platform.OS === "ios" ? undefined : instance.hint}
      layout={grid.layout}
      style={grid.style}
    >
      {list.map((swatch) => {
        const selected = sameHexColor(state.value, swatch.value, state.supportsAlpha);
        const itemDisabled = state.disabled || Boolean(swatch.disabled);
        const displayColor =
          normalizeHexColor(swatch.value, state.supportsAlpha) ?? swatch.value;
        return (
          <Semantics
            key={`${swatch.value}-${swatch.label}`}
            role="radio"
            label={swatch.label}
            value={displayColor}
            selected={selected}
            disabled={itemDisabled}
            onActivate={() => instance.selectByUser(swatch.value)}
            layout={swatchSlot.layout}
            style={{
              ...swatchSlot.style,
              opacity: itemDisabled ? tokens.opacity.disabled : 1,
            }}
          >
            <View
              layout={{
                width: dims.ring,
                height: dims.ring,
                alignItems: "center",
                justifyContent: "center",
                borderWidth: selected ? 2 : 0,
              }}
              style={{
                borderColor: selected ? tokens.colors.focus : undefined,
                cornerRadius: tokens.radius.full,
              }}
            >
              <View
                layout={{
                  width: dims.circle,
                  height: dims.circle,
                  borderWidth: 1,
                }}
                style={{
                  background: displayColor,
                  borderColor: tokens.colors.border,
                  cornerRadius: tokens.radius.full,
                }}
              />
            </View>
          </Semantics>
        );
      })}
    </Semantics>
  );
});

type TextPartProps = PartProps<ColorPickerPart> & { children?: string };

const PickerText = memo(function PickerText({
  name,
  children,
  ...props
}: TextPartProps & { name: "label" | "hint" | "value" }) {
  const { instance, part } = parts.usePart(props, name);
  const content =
    children ?? (name === "value" ? instance.context.state.value : instance[name]);
  if (!content) return null;
  const { text, layout, style } = instance.style(part);
  return (
    <Semantics accessibilityHidden layout={layout} style={style}>
      <Text {...text}>{content}</Text>
    </Semantics>
  );
});

function Label(props: TextPartProps) {
  return <PickerText {...props} name="label" />;
}
function Hint(props: TextPartProps) {
  return <PickerText {...props} name="hint" />;
}
function Value(props: TextPartProps) {
  return <PickerText {...props} name="value" />;
}

export const ColorPicker = { Root, Label, Hint, Value, Well, Swatches };
