import { isValidElement, memo, useCallback, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { Text, View, processColor, type SharedViewProps } from "nitro-ui-renderer";
import { action, useAgentControl } from "../../agent";
import { useStableCallback, type Controller, type ValueOptions } from "../../core";
import { selectionChanged } from "../../native/actions/haptics";
import { Semantics } from "../../native/semantics";
import type { NativeRadioGroup } from "../../native/selection/NativeRadioGroup.nitro";
import { RadioGroupHost } from "../../native/selection/radio-group-host";
import {
  createSingleSelection,
  selectedValue,
  type SelectionOption,
} from "../../native/selection/single-selection";
import { selectionChildren } from "../../native/selection/children";
import { useNativeValue } from "../../native/selection/use-native-value";
import {
  createParts,
  resolvePartStyle,
  usePartStyles,
  type PartProps,
  type PartStyleResolver,
  type PartStyles,
  type StyleContext,
} from "../../parts";
import { textStyle, useTheme } from "../../theme";
import { radioGroupPrimitive, type RadioGroupActions, type RadioGroupState } from "./primitive";
import { hostFontSize, hostThemeFontSize } from "../../theme/dynamic-type";

export type RadioGroupPart = (typeof radioGroupPrimitive.parts)[number];
export type RadioGroupVariant = "stacked" | "inline";
export type RadioGroupSize = "sm" | "md" | "lg";
type RadioGroupStyles = PartStyles<
  RadioGroupPart,
  RadioGroupVariant,
  RadioGroupSize,
  RadioGroupState
>;
type RadioGroupContext = StyleContext<RadioGroupVariant, RadioGroupSize, RadioGroupState>;

export type RadioGroupItemProps = SelectionOption &
  PartProps<RadioGroupPart> & { children?: ReactNode };
type TextProps = PartProps<RadioGroupPart> & { children?: string };

export type RadioGroupProps = Pick<SharedViewProps, "layout"> &
  Omit<ValueOptions<string>, "onValueCommit"> & {
    label: string;
    hint?: string;
    options?: readonly RadioGroupItemProps[];
    variant?: RadioGroupVariant;
    size?: RadioGroupSize;
    styles?: RadioGroupStyles;
    api?: Controller<RadioGroupActions>;
    agentId?: string;
    children?: ReactNode;
  };

type Instance = {
  context: RadioGroupContext;
  style: PartStyleResolver<RadioGroupPart>;
  label: string;
  hint?: string;
};

const parts = createParts<RadioGroupPart, Instance>("RadioGroup");

const sizeMetrics = {
  sm: { row: 44, font: "subheadline" as const },
  md: { row: 48, font: "callout" as const },
  lg: { row: 56, font: "headline" as const },
};

const defaults: RadioGroupStyles = {
  root: ({ tokens }) => ({ layout: { gap: tokens.spacing.xs } }),
  label: ({ tokens, state }) => ({
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
    text: { ...textStyle(tokens, "callout", tokens.colors.foreground), fontWeight: "semibold" },
  }),
  hint: ({ tokens, state }) => ({
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
    text: textStyle(tokens, "footnote", tokens.colors.muted),
  }),
  item: ({ size }) => ({ layout: { minHeight: sizeMetrics[size].row } }),
  indicator: ({ tokens }) => ({ text: { color: tokens.colors.accent } }),
  itemLabel: ({ tokens, size }) => ({
    text: {
      ...textStyle(tokens, sizeMetrics[size].font),
    },
  }),
};

export function useRadioGroupPart(props: PartProps<RadioGroupPart>, defaultPart: RadioGroupPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root(props: RadioGroupProps) {
  const { tokens } = useTheme();
  const native = useRef<NativeRadioGroup | null>(null);
  const children = selectionChildren(props.children);
  const items = children.filter(
    (child) => isValidElement<RadioGroupItemProps>(child) && child.type === Item,
  );
  const options =
    props.options ??
    items.flatMap((item) => (isValidElement<RadioGroupItemProps>(item) ? [item.props] : []));

  const { model, settle, localValue } = useNativeValue({ ...props, options }, createSingleSelection, (value) =>
    native.current?.setValue(value),
  );
  const bind = useCallback(
    (view: NativeRadioGroup | null) => {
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

  const variant = props.variant ?? "stacked";
  const size = props.size ?? "md";
  const value = selectedValue(options, props.value ?? localValue);
  const state: RadioGroupState = { disabled: props.disabled ?? false, value };

  const { context, style } = usePartStyles<
    RadioGroupPart,
    RadioGroupVariant,
    RadioGroupSize,
    RadioGroupState
  >(tokens, variant, size, state, defaults, props.styles, "radioGroup");

  const choices = options.map((item) => {
    const itemContext: RadioGroupContext = {
      ...context,
      state: { ...state, disabled: state.disabled || Boolean(item.disabled) },
    };
    const itemStyle = (part: RadioGroupPart) =>
      item.disabled
        ? resolvePartStyle(part, itemContext, defaults, props.styles, "radioGroup")
        : style(part);
    const indicator = selectionChildren(item.children).find(
      (child) => isValidElement<TextProps>(child) && child.type === Indicator,
    );
    const itemLabel = selectionChildren(item.children).find(
      (child) => isValidElement<TextProps>(child) && child.type === ItemLabel,
    );
    const indicatorStyle = itemStyle(
      isValidElement<TextProps>(indicator) ? (indicator.props.part ?? "indicator") : "indicator",
    );
    const labelStyle = itemStyle(
      isValidElement<TextProps>(itemLabel) ? (itemLabel.props.part ?? "itemLabel") : "itemLabel",
    );
    const row = itemStyle(item.part ?? "item");
    const targetSize = row.layout?.minHeight;
    return {
      key: item.value,
      label: isValidElement<TextProps>(itemLabel)
        ? (itemLabel.props.children ?? item.label)
        : item.label,
      disabled: Boolean(item.disabled),
      textColor: processColor(labelStyle.text?.color ?? tokens.colors.foreground),
      indicatorColor: processColor(indicatorStyle.text?.color ?? tokens.colors.accent),
      fontSize:
        hostFontSize(labelStyle.text) ??
        hostThemeFontSize(tokens, tokens.text[sizeMetrics[size].font].fontSize),
      fontAsset: labelStyle.text?.font,
      fontWeight: labelStyle.text?.fontWeight,
      targetSize: typeof targetSize === "number" ? Math.max(44, targetSize) : 48,
      background:
        row.style?.background === undefined ? undefined : processColor(row.style.background),
      borderColor:
        row.style?.borderColor === undefined ? undefined : processColor(row.style.borderColor),
      borderWidth: typeof row.layout?.borderWidth === "number" ? row.layout.borderWidth : undefined,
      cornerRadius: row.style?.cornerRadius,
      opacity: row.style?.opacity,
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
    component: "RadioGroup",
    role: "radiogroup",
    name: props.label,
    value,
    state: { disabled: state.disabled },
    options: choices
      .filter((item) => !item.disabled)
      .map(({ key, label }) => ({ key, name: label })),
    actions: agentActions,
  });

  const content = children.filter(
    (child) => !items.includes(child) && !(isValidElement(child) && child.type === Hint),
  );
  const hint = children.find((child) => isValidElement<TextProps>(child) && child.type === Hint);
  const spokenHint = isValidElement<TextProps>(hint)
    ? (hint.props.children ?? props.hint)
    : props.hint;

  const instance = useMemo<Instance>(
    () => ({ context, style, label: props.label, hint: props.hint }),
    [context, style, props.label, props.hint],
  );
  const root = style("root");

  return (
    <parts.Provider instance={instance}>
      <View layout={{ ...root.layout, ...props.layout }} style={root.style}>
        {content.length > 0 ? content : <Label />}
        <RadioGroupHost
          ref={bind}
          label={props.label}
          hint={spokenHint}
          disabled={state.disabled}
          horizontal={variant === "inline"}
          options={choices}
          onSelect={selectByUser}
        />
        {hint ?? (props.hint ? <Hint /> : null)}
      </View>
    </parts.Provider>
  );
}

const GroupText = memo(function GroupText({
  name,
  children,
  ...props
}: TextProps & { name: "label" | "hint" }) {
  const { instance, part } = parts.usePart(props, name);
  const content = children ?? instance[name];
  if (!content) return null;
  const { text, layout, style } = instance.style(part);
  return (
    <Semantics accessibilityHidden layout={layout} style={style}>
      <Text {...text}>{content}</Text>
    </Semantics>
  );
});

function Label(props: TextProps) {
  return <GroupText {...props} name="label" />;
}
function Hint(props: TextProps) {
  return <GroupText {...props} name="hint" />;
}

// The native group draws these option parts from their configuration.
function Item(_props: RadioGroupItemProps) {
  return null;
}
function ItemLabel(_props: TextProps) {
  return null;
}
function Indicator(_props: PartProps<RadioGroupPart>) {
  return null;
}

export const RadioGroup = { Root, Label, Item, Indicator, ItemLabel, Hint };
