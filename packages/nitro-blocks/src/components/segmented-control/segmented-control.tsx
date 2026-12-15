import { Platform } from "nitro-ui-core";
import { nativeLabelStyle } from "../../theme/type-style";
import {
  isValidElement,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactElement,
  type ReactNode,
} from "react";
import { processColor, type SharedViewProps } from "nitro-ui-renderer";
import { action, useAgentControl } from "../../agent";
import { useStableCallback, type Controller, type ValueOptions } from "../../core";
import { selectionChanged } from "../../native/actions/haptics";
import { MaterialView } from "../../native/material";
import type { NativeSegmentedControl } from "../../native/selection/NativeSegmentedControl.nitro";
import { SegmentedControlHost } from "../../native/selection/segmented-control-host";
import {
  createSingleSelection,
  selectedValue,
  type SelectionOption,
} from "../../native/selection/single-selection";
import { mixSelectionColors } from "../../native/selection/color";
import { selectionChildren } from "../../native/selection/children";
import { useNativeValue } from "../../native/selection/use-native-value";
import {
  createParts,
  usePartStyles,
  type PartProps,
  type PartStyleResolver,
  type PartStyles,
  type StyleContext,
} from "../../parts";
import { useTheme } from "../../theme";
import {
  segmentedControlPrimitive,
  type SegmentedControlActions,
  type SegmentedControlState,
} from "./primitive";
import { hostFontSize, hostThemeFontSize } from "../../theme/dynamic-type";

export type SegmentedControlPart = (typeof segmentedControlPrimitive.parts)[number];
export type SegmentedControlVariant = "text" | "icon" | "mixed";
export type SegmentedControlSize = "sm" | "md" | "lg";
type SegmentStyles = PartStyles<
  SegmentedControlPart,
  SegmentedControlVariant,
  SegmentedControlSize,
  SegmentedControlState
>;
type SegmentContext = StyleContext<
  SegmentedControlVariant,
  SegmentedControlSize,
  SegmentedControlState
>;

export type SegmentIcon = { iosSymbol: string; androidDrawable: string };
type IconProps = SegmentIcon & PartProps<SegmentedControlPart>;
type LabelProps = PartProps<SegmentedControlPart> & { children?: string };
export type SegmentProps = SelectionOption &
  PartProps<SegmentedControlPart> & {
    icon?: SegmentIcon;
    children?: ReactNode;
  };

export type SegmentedControlProps = Pick<SharedViewProps, "layout"> &
  Omit<ValueOptions<string>, "onValueCommit"> & {
    label: string;
    options?: readonly SegmentProps[];
    variant?: SegmentedControlVariant;
    size?: SegmentedControlSize;
    /** Place the segmented control on a Liquid Glass pill when supported (opaque fallback otherwise). */
    glass?: boolean;
    styles?: SegmentStyles;
    api?: Controller<SegmentedControlActions>;
    agentId?: string;
    children?: ReactNode;
  };

type Instance = {
  context: SegmentContext;
  style: PartStyleResolver<SegmentedControlPart>;
};

const parts = createParts<SegmentedControlPart, Instance>("SegmentedControl");

const sizeMetrics = {
  sm: { minHeight: 44, font: "footnote" as const },
  md: { minHeight: 48, font: "subheadline" as const },
  lg: { minHeight: 52, font: "callout" as const },
};

const defaults: SegmentStyles = {
  root: ({ tokens, size, state }) => ({
    layout: { minHeight: sizeMetrics[size].minHeight },
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
  }),
  label: ({ tokens, size }) => ({
    text: nativeLabelStyle(tokens, sizeMetrics[size].font, Platform.OS),
  }),
  icon: ({ tokens, size }) => ({
    text: { color: tokens.colors.foreground, fontSize: sizeMetrics[size].minHeight * 0.4 },
  }),
};

export function useSegmentedControlPart(
  props: PartProps<SegmentedControlPart>,
  defaultPart: SegmentedControlPart,
) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root(props: SegmentedControlProps) {
  const { tokens, scheme, material } = useTheme();
  const native = useRef<NativeSegmentedControl | null>(null);
  const items = selectionChildren(props.children).filter(
    (child): child is ReactElement<SegmentProps> =>
      isValidElement<SegmentProps>(child) && child.type === Segment,
  );
  const options = props.options ?? items.map(({ props: itemProps }) => itemProps);
  const { model, settle, localValue } = useNativeValue({ ...props, options }, createSingleSelection, (value) =>
    native.current?.setValue(value),
  );
  const bind = useCallback(
    (view: NativeSegmentedControl | null) => {
      native.current = view;
      view?.setValue(model.get());
    },
    [model],
  );
  useLayoutEffect(() => props.api?.attach(model.actions), [props.api, model]);

  const selectByUser = useStableCallback((key: string) => {
    const status = model.actions.select(key, "user");
    if (status === "accepted" || status === "requested") selectionChanged();
  });

  const variant = props.variant ?? "text";
  const size = props.size ?? "md";
  const wantsGlass = props.glass ?? false;
  const activeGlass = wantsGlass && material === "glass";
  const value = selectedValue(options, props.value ?? localValue);
  const state: SegmentedControlState = {
    disabled: props.disabled ?? false,
    value,
    glass: activeGlass,
  };

  const { context, style } = usePartStyles<
    SegmentedControlPart,
    SegmentedControlVariant,
    SegmentedControlSize,
    SegmentedControlState
  >(tokens, variant, size, state, defaults, props.styles, "segmentedControl");

  const root = style("root");
  const segments = options.map((option) => {
    const children = selectionChildren(option.children);
    const iconPart = children.find(
      (child) => isValidElement<IconProps>(child) && child.type === Icon,
    );
    const labelPart = children.find(
      (child) => isValidElement<LabelProps>(child) && child.type === Label,
    );
    const usesIcons = variant !== "text";
    const icon = usesIcons
      ? isValidElement<IconProps>(iconPart)
        ? iconPart.props
        : option.icon
      : undefined;
    const label = isValidElement<LabelProps>(labelPart)
      ? (labelPart.props.children ?? option.label)
      : option.label;
    const iconStyle = style(
      isValidElement<IconProps>(iconPart) ? (iconPart.props.part ?? "icon") : "icon",
    );
    return {
      iconColor:
        icon === undefined || iconStyle.text?.color === undefined
          ? undefined : processColor(iconStyle.text.color),
      iconSize: icon === undefined ? undefined : iconStyle.text?.fontSize,
      key: option.value,
      label,
      iosSymbol: icon?.iosSymbol,
      androidDrawable: icon?.androidDrawable,
      disabled: Boolean(option.disabled),
    };
  });

  const agentActions = useMemo(
    () => ({
      select: action(
        (input): input is string => typeof input === "string",
        (key, source) => settle(model.actions.select(key, source), key),
      ),
    }),
    [model, settle],
  );

  useAgentControl(props.agentId, {
    component: "SegmentedControl",
    role: "radiogroup",
    name: props.label,
    value,
    state: { disabled: state.disabled },
    options: segments
      .filter((item) => !item.disabled)
      .map(({ key, label }) => ({ key, name: label })),
    actions: agentActions,
  });

  const selected = options.find((option) => option.value === value);
  const selectedLabel = selectionChildren(selected?.children).find(
    (child) => isValidElement<LabelProps>(child) && child.type === Label,
  );
  const labelStyle = style(
    isValidElement<LabelProps>(selectedLabel) ? (selectedLabel.props.part ?? "label") : "label",
  );
  const segmentStyle = style(selected?.part ?? "segment");
  const defaultSelection =
    scheme === "dark"
      ? mixSelectionColors(tokens.colors.surfaceTertiary, tokens.colors.foreground, 0.16)
      : tokens.colors.surface;

  const instance = useMemo<Instance>(() => ({ context, style }), [context, style]);

  const host = (
    <SegmentedControlHost
      ref={bind}
      label={props.label}
      disabled={state.disabled}
      layout={wantsGlass ? root.layout : { ...root.layout, ...props.layout }}
      style={root.style}
      segments={segments}
      textColor={processColor(labelStyle.text?.color ?? tokens.colors.foreground)}
      selectedColor={processColor(segmentStyle.style?.background ?? defaultSelection)}
      fontAsset={labelStyle.text?.font}
      fontWeight={labelStyle.text?.fontWeight}
      fontSize={
        hostFontSize(labelStyle.text) ??
        hostThemeFontSize(tokens, tokens.text[sizeMetrics[size].font].fontSize)
      }
      onSelect={selectByUser}
    />
  );

  const glassRadius = (sizeMetrics[size].minHeight + tokens.spacing.xxs * 2) / 2;

  return (
    <parts.Provider instance={instance}>
      {wantsGlass ? (
        <MaterialView
          effect="regular"
          interactive
          fallback={{ background: tokens.colors.default, borderColor: tokens.colors.border }}
          layout={{ padding: tokens.spacing.xxs, ...props.layout }}
          style={{ cornerRadius: glassRadius, cornerCurve: "continuous" }}
        >
          {host}
        </MaterialView>
      ) : (
        host
      )}
    </parts.Provider>
  );
}

// The native segmented control draws these parts from their configuration.
function Segment(_props: SegmentProps) {
  return null;
}
function Label(_props: LabelProps) {
  return null;
}
function Icon(_props: IconProps) {
  return null;
}

export const SegmentedControl = { Root, Segment, Label, Icon };
