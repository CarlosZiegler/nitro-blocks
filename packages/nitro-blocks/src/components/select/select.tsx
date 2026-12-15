import { nativeLabelStyle } from "../../theme/type-style";
import { Platform } from "nitro-ui-core";
import { minTouchTarget } from "../../native/semantics/touch-target";
import {
  useMemo,
  useReducer,
  type ReactNode,
} from "react";
import { Text, View } from "nitro-ui-renderer";
import { action, AgentPresentation, noArgs, useAgentControl } from "../../agent";
import { useStableCallback, type Controller, type ValueOptions } from "../../core";
import {
  createParts,
  usePartStyles,
  useShallowStable,
  type PartStyleResolver,
  type PartProps,
  type PartStyles,
  type StyleContext,
} from "../../parts";
import { textStyle, useTheme } from "../../theme";
import type { NativeSelect } from "./NativeSelect.nitro";
import { SelectHost } from "./native-select";
import {
  selectPrimitive,
  type SelectActions,
  type SelectItem,
  type SelectState,
} from "./primitive";

import { useSelect } from "./use-select";
import { hostFontSize } from "../../theme/dynamic-type";

export type SelectPart = (typeof selectPrimitive.parts)[number];
export type SelectVariant = "compact" | "field";
export type SelectSize = "sm" | "md" | "lg";
export type SelectStyles = PartStyles<SelectPart, SelectVariant, SelectSize, SelectState>;
export type SelectProps = Omit<ValueOptions<string | null>, "onValueCommit"> & {
  label: string;
  hint?: string;
  placeholder: string;
  doneLabel: string;
  cancelLabel: string;
  items: readonly SelectItem[];
  variant?: SelectVariant;
  size?: SelectSize;
  styles?: SelectStyles;
  api?: Controller<SelectActions>;
  agentId?: string;
  children?: ReactNode;
};
type Instance = {
  context: StyleContext<SelectVariant, SelectSize, SelectState>;
  props: SelectProps;
  style: PartStyleResolver<SelectPart>;
  api: SelectActions;
  displayValue: string;
  bindPicker(view: NativeSelect | null): void;
};

const parts = createParts<SelectPart, Instance>("Select");
const defaults: SelectStyles = {
  root: ({ tokens }) => ({ layout: { gap: tokens.spacing.sm } }),
  label: ({ tokens }) => ({
    text: textStyle(tokens, "headline"),
  }),
  trigger: ({ tokens, size, variant, state }) => ({
    layout: {
      minHeight: Math.max(minTouchTarget(Platform.OS), tokens.control[size] + (size === "md" ? tokens.spacing.xs : 0)),
      minWidth: minTouchTarget(Platform.OS),
      borderWidth: variant === "field" || state.open ? 1 : 0,
    },
    style: {
      background: variant === "field" && !state.disabled ? tokens.colors.fieldBackground : tokens.colors.surfaceSecondary,
      borderColor: state.open ? tokens.colors.focus : tokens.colors.fieldBorder,
      cornerRadius: tokens.radius.field,
      cornerCurve: "continuous",
    },
  }),
  value: ({ tokens, state }) => ({
    text: nativeLabelStyle(tokens, "body", Platform.OS, state.value === null ? tokens.colors.muted : tokens.colors.fieldForeground),
  }),
  hint: ({ tokens }) => ({
    text: textStyle(tokens, "footnote", tokens.colors.muted),
  }),
};

export function useSelectPart(props: PartProps<SelectPart>, defaultPart: SelectPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root(props: SelectProps) {
  const { tokens } = useTheme();
  const { api, state, bindPicker, displayValue } = useSelect(props);
  const appearance = usePartStyles<SelectPart, SelectVariant, SelectSize, SelectState>(
    tokens, props.variant ?? "field", props.size ?? "md", state, defaults, props.styles, "select",
  );
  const instance = useShallowStable({
    props: useShallowStable(props),
    api,
    displayValue,
    bindPicker,
    ...appearance,
  } satisfies Instance);
  const root = appearance.style("root");
  return (
    <parts.Provider instance={instance}>
      <View layout={root.layout} style={root.style}>
        {props.children ?? (
          <>
            <Label />
            <Trigger />
            <Hint />
          </>
        )}
      </View>
      <SelectAgent instance={instance} />
      {state.open && (
        <AgentPresentation>
          <SelectAgent instance={instance} popup />
        </AgentPresentation>
      )}
    </parts.Provider>
  );
}

function SelectAgent({ instance, popup = false }: { instance: Instance; popup?: boolean }) {
  const {
    props,
    api,
    context: { state },
    displayValue,
  } = instance;
  useAgentControl(props.agentId, {
    component: "Select",
    role: popup ? "listbox" : "combobox",
    name: props.label,
    value: state.value,
    text: displayValue,
    state: { disabled: state.disabled },
    options: props.items
      .filter((item) => !item.disabled)
      .map(({ key, label }) => ({ key, name: label })),
    actions: popup
      ? {
          select: action((key): key is string => typeof key === "string", api.select),
          close: action(noArgs, (_, source) => api.close(source)),
        }
      : { open: action(noArgs, (_, source) => api.open(source)) },
  });
  return null;
}

function Trigger(props: PartProps<SelectPart>) {
  const [, remeasure] = useReducer((revision: number) => revision + 1, 0);
  const { instance } = parts.usePart(props, "trigger");
  const { layout, style, text } = useSelectPart(props, "trigger");
  const valueStyle = useSelectPart({}, "value").text;
  const { scheme, reducedMotion } = useTheme();
  const {
    props: field,
    context: { state },
    api,
    displayValue,
  } = instance;
  const choices = useMemo(() => field.items.map(({ key, label, disabled }) => ({
    key, label, disabled: !!disabled,
  })), [field.items]);
  const onOpen = useStableCallback(() => api.open("user"));
  const onClose = useStableCallback(() => api.close("user"));
  const onSelect = useStableCallback((key: string) => { void api.select(key, "user"); });
  return (
    <SelectHost
      ref={instance.bindPicker}
      textColor={text?.color ?? valueStyle?.color}
      onIntrinsicSizeChange={remeasure}
      fontAsset={text?.font ?? valueStyle?.font}
      fontWeight={text?.fontWeight ?? valueStyle?.fontWeight}
      fontSize={hostFontSize(text, valueStyle)}
      open={state.open}
      disabled={state.disabled}
      label={field.label}
      hint={field.hint}
      displayValue={displayValue}
      selection={state.value ?? undefined}
      choices={choices}
      doneLabel={field.doneLabel}
      cancelLabel={field.cancelLabel}
      dark={scheme === "dark"}
      animatePresentation={!reducedMotion}
      layout={layout}
      style={style}
      onOpen={onOpen}
      onClose={onClose}
      onSelect={onSelect}
    />
  );
}

type TextPartProps = PartProps<SelectPart> & { children?: string };

function FieldText({
  name,
  children,
  ...props
}: TextPartProps & { name: "label" | "value" | "hint" | "item" }) {
  const { instance } = parts.usePart(props, name);
  const { text, ...view } = useSelectPart(props, name);
  const content =
    children ??
    (name === "value" ? instance.displayValue : name === "item" ? undefined : instance.props[name]);
  return content ? (
    <Text {...view} {...text}>
      {content}
    </Text>
  ) : null;
}

function Label(props: TextPartProps) {
  return <FieldText {...props} name="label" />;
}
function Value(props: TextPartProps) {
  return <FieldText {...props} name="value" />;
}
function Hint(props: TextPartProps) {
  return <FieldText {...props} name="hint" />;
}
function Item(props: TextPartProps & { children: string }) {
  return <FieldText {...props} name="item" />;
}

export const Select = { Root, Label, Trigger, Value, Item, Hint };
