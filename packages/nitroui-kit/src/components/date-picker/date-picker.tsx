import { nativeLabelStyle } from "../../theme/type-style";
import { Platform } from "nitro-ui-core";
import { minTouchTarget } from "../../native/semantics/touch-target";
import {
  memo,
  useReducer,
  type ReactNode,
} from "react";
import { Text, View } from "nitro-ui-renderer";
import { action, AgentPresentation, noArgs, useAgentControl } from "../../agent";
import { useStableCallback, type Controller, type ValueOptions } from "../../core";
import { overlayButtonStyle } from "../../native/presentation/overlay-trigger";
import { Semantics } from "../../native/semantics";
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
import type { NativeDatePicker } from "./NativeDatePicker.nitro";
import { DatePickerHost } from "./native-date-picker";
import {
  datePickerPrimitive,
  isCivilDate,
  type CivilDate,
  type DateBounds,
  type DatePickerActions,
  type DatePickerState,
} from "./primitive";

import { useDatePicker } from "./use-date-picker";
import { hostFontSize } from "../../theme/dynamic-type";

export type DatePickerPart = (typeof datePickerPrimitive.parts)[number];
export type DatePickerSize = "compact" | "regular";
export type DatePickerStyles = PartStyles<DatePickerPart, "date", DatePickerSize, DatePickerState>;
export type DatePickerProps = Omit<ValueOptions<CivilDate | null>, "onValueCommit"> &
  DateBounds & {
    label: string;
    placeholder: string;
    hint?: string;
    confirmLabel: string;
    cancelLabel: string;
    locale?: string;
    size?: DatePickerSize;
    styles?: DatePickerStyles;
    api?: Controller<DatePickerActions>;
    agentId?: string;
    children?: ReactNode;
  };
type Instance = {
  context: StyleContext<"date", DatePickerSize, DatePickerState>;
  props: DatePickerProps;
  style: PartStyleResolver<DatePickerPart>;
  api: DatePickerActions;
  displayValue: string;
  bindPicker(view: NativeDatePicker | null): void;
};

const parts = createParts<DatePickerPart, Instance>("DatePicker");
const fieldStyle: DatePickerStyles["trigger"] = ({ tokens, size, state }) => ({
  layout: {
    minHeight: Math.max(minTouchTarget(Platform.OS), size === "compact" ? tokens.control.md : tokens.control.lg),
    minWidth: minTouchTarget(Platform.OS),
    borderWidth: 1,
  },
  style: {
    background: state.disabled ? tokens.colors.surfaceSecondary : tokens.colors.fieldBackground,
    borderColor: state.open ? tokens.colors.focus : tokens.colors.fieldBorder,
    cornerRadius: tokens.radius.field,
    cornerCurve: "continuous",
  },
});
const defaults: DatePickerStyles = {
  root: ({ tokens }) => ({ layout: { gap: tokens.spacing.sm } }),
  label: ({ tokens }) => ({ text: textStyle(tokens, "headline") }),
  trigger: fieldStyle,
  value: ({ tokens, state }) => ({
    text: nativeLabelStyle(tokens, "body", Platform.OS, state.value === null ? tokens.colors.muted : tokens.colors.fieldForeground),
  }),
  picker: fieldStyle,
  confirm: overlayButtonStyle,
  cancel: ({ tokens }) => overlayButtonStyle({ tokens, state: { disabled: false } }),
};

export function useDatePickerPart(props: PartProps<DatePickerPart>, defaultPart: DatePickerPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function Root(props: DatePickerProps) {
  const { tokens } = useTheme();
  const { api, state, bindPicker, displayValue } = useDatePicker(props);
  const appearance = usePartStyles<DatePickerPart, "date", DatePickerSize, DatePickerState>(
    tokens, "date", props.size ?? "regular", state, defaults, props.styles, "datePicker",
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
          </>
        )}
      </View>
      <DatePickerAgent instance={instance} />
      {state.open && (
        <AgentPresentation>
          <DatePickerAgent instance={instance} popup />
        </AgentPresentation>
      )}
    </parts.Provider>
  );
}

function DatePickerAgent({ instance, popup = false }: { instance: Instance; popup?: boolean }) {
  const {
    props,
    api,
    displayValue,
    context: { state },
  } = instance;
  useAgentControl(props.agentId, {
    component: "DatePicker",
    role: popup ? "dialog" : "button",
    name: props.label,
    text: displayValue,
    value: popup ? state.draft : state.value,
    state: { disabled: state.disabled },
    actions: popup
      ? {
          setDate: action(isCivilDate, api.setDate),
          confirm: action(noArgs, (_, source) => api.confirm(source)),
          cancel: action(noArgs, (_, source) => api.cancel(source)),
        }
      : { open: action(noArgs, (_, source) => api.open(source)) },
  });
  return null;
}

function Trigger(props: PartProps<DatePickerPart>) {
  const [, remeasure] = useReducer((revision: number) => revision + 1, 0);
  const { instance } = parts.usePart(props, "trigger");
  const { layout, style, text } = useDatePickerPart(props, "trigger");
  const valueStyle = useDatePickerPart({}, "value").text;
  const { scheme, reducedMotion } = useTheme();
  const {
    props: field,
    context: { state },
    api,
    displayValue,
  } = instance;
  const edit = useStableCallback((date: string) => {
    if (isCivilDate(date)) return api.setDate(date, "user");
    return "refused";
  });
  const onOpen = useStableCallback(() => api.open("user"));
  const onCancel = useStableCallback(() => api.cancel("user"));
  const onConfirm = useStableCallback((date: string) => {
    if (edit(date) === "accepted") void api.confirm("user");
  });
  return (
    <DatePickerHost
      ref={instance.bindPicker}
      open={state.open}
      disabled={state.disabled}
      label={field.label}
      hint={field.hint}
      displayValue={displayValue}
      draftDate={state.draft ?? undefined}
      minimum={field.minimum}
      maximum={field.maximum}
      confirmLabel={field.confirmLabel}
      cancelLabel={field.cancelLabel}
      dark={scheme === "dark"}
      animatePresentation={!reducedMotion}
      layout={layout}
      style={style}
      textColor={text?.color ?? valueStyle?.color}
      onIntrinsicSizeChange={remeasure}
      fontAsset={text?.font ?? valueStyle?.font}
      fontWeight={text?.fontWeight ?? valueStyle?.fontWeight}
      fontSize={hostFontSize(text, valueStyle)}
      onOpen={onOpen}
      onCancel={onCancel}
      onDate={edit}
      onConfirm={onConfirm}
    />
  );
}

type TextPartProps = PartProps<DatePickerPart> & { children?: string };

function FieldText({ name, children, ...props }: TextPartProps & { name: "label" | "value" }) {
  const { instance } = parts.usePart(props, name);
  const { text, ...view } = useDatePickerPart(props, name);
  return (
    <Text {...view} {...text}>
      {children ?? (name === "value" ? instance.displayValue : instance.props.label)}
    </Text>
  );
}

function Label(props: TextPartProps) {
  return <FieldText {...props} name="label" />;
}
function Value(props: TextPartProps) {
  return <FieldText {...props} name="value" />;
}
function Picker(props: PartProps<DatePickerPart>) {
  return <Trigger part={props.part ?? "picker"} />;
}

const DateAction = memo(function DateAction({
  name,
  children,
  ...props
}: TextPartProps & { name: "confirm" | "cancel" }) {
  const { instance } = parts.usePart(props, name);
  const { text, ...view } = useDatePickerPart(props, name);
  const label =
    children ?? (name === "cancel" ? instance.props.cancelLabel : instance.props.confirmLabel);
  const activate = useStableCallback(() => {
    void instance.api[name]("user");
  });
  return (
    <Semantics
      role="button"
      label={label}
      disabled={name === "confirm" && instance.context.state.disabled}
      onActivate={activate}
      {...view}
    >
      <Text {...text}>{label}</Text>
    </Semantics>
  );
});

function Confirm(props: TextPartProps) {
  return <DateAction {...props} name="confirm" />;
}
function Cancel(props: TextPartProps) {
  return <DateAction {...props} name="cancel" />;
}

export const DatePicker = { Root, Label, Trigger, Value, Picker, Confirm, Cancel };
