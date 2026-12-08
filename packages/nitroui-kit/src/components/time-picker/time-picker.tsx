import { useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { processColor, Text, View } from "nitro-ui-renderer";
import { action, AgentPresentation, noArgs, useAgentControl } from "../../agent";
import { useStableCallback, type ActionSource, type ActionStatus, type Controller, type ValueOptions } from "../../core";
import { createSnapshotStore, createValueStore, useValueSnapshot } from "../../core/value-store";
import { useSettleChange } from "../../core/use-settle-change";
import { impact, selectionChanged } from "../../native/actions/haptics";
import {
  createParts,
  usePartStyles,
  useShallowStable,
  type PartProps,
  type PartStyleResolver,
  type PartStyles,
  type StyleContext,
} from "../../parts";
import { textStyle, useTheme } from "../../theme";
import { hostFontSize } from "../../theme/dynamic-type";
import { runtimeLocale } from "../calendar/locale";
import { TimePickerHost } from "./native-time-picker";
import {
  formatTime,
  fullTime,
  hourCycleFor,
  initialTime,
  isCivilTime,
  minuteIntervals,
  nearestTime,
  normalizeTime,
  snapToInterval,
  timeInBounds,
  timeFromSeconds,
  timePickerPrimitive,
  timeWindow,
  type CivilTime,
  type HourCycle,
  type MinuteInterval,
  type TimeBounds,
  type TimePickerActions,
  type TimePickerState,
  type TimePickerVariant,
} from "./primitive";

export type TimePickerPart = (typeof timePickerPrimitive.parts)[number];
export type TimePickerSize = "compact" | "regular";
export type TimePickerStyles = PartStyles<TimePickerPart, TimePickerVariant, TimePickerSize, TimePickerState>;
export type TimePickerProps = Omit<ValueOptions<CivilTime | null>, "onValueCommit"> &
  TimeBounds & {
    label: string;
    /** Field text before a time is chosen. */
    placeholder: string;
    confirmLabel: string;
    cancelLabel: string;
    hint?: string;
    /** `field` (default), `compact`, `wheels` or `inline`. */
    variant?: TimePickerVariant;
    /** Minutes between choices. Default 1. */
    minuteInterval?: MinuteInterval;
    /** Edit seconds too; the value becomes `HH:mm:ss`. */
    seconds?: boolean;
    /** Defaults to the locale's clock. */
    hourCycle?: HourCycle;
    locale?: string;
    /** Android Material picker: start on the `dial` (default) or `keyboard` input. */
    inputMode?: "dial" | "keyboard";
    /** Spoken names of the wheels. Default to `label` when omitted. */
    hourLabel?: string;
    minuteLabel?: string;
    secondLabel?: string;
    size?: TimePickerSize;
    styles?: TimePickerStyles;
    api?: Controller<TimePickerActions>;
    agentId?: string;
    children?: ReactNode;
  };

type Instance = {
  context: StyleContext<TimePickerVariant, TimePickerSize, TimePickerState>;
  style: PartStyleResolver<TimePickerPart>;
  props: TimePickerProps;
  api: TimePickerActions;
  displayValue: string;
  locale: string;
  hourCycle: HourCycle;
  onNativeTime(time: string): boolean;
};

const parts = createParts<TimePickerPart, Instance>("TimePicker");

const defaults: TimePickerStyles = {
  root: ({ tokens }) => ({ layout: { gap: tokens.spacing.sm } }),
  label: ({ tokens }) => ({ text: textStyle(tokens, "headline") }),
  trigger: ({ tokens, size, state, variant }) => ({
    layout: {
      minHeight: size === "compact" || variant === "compact" ? tokens.control.md : tokens.control.lg,
      minWidth: 44,
      borderWidth: variant === "compact" ? 0 : 1,
      alignSelf: variant === "compact" ? "flex-start" : "stretch",
    },
    style: {
      background: variant === "compact" ? tokens.colors.default
        : state.disabled ? tokens.colors.surfaceSecondary : tokens.colors.fieldBackground,
      borderColor: state.open ? tokens.colors.focus : tokens.colors.fieldBorder,
      cornerRadius: variant === "compact" ? tokens.radius.control : tokens.radius.field,
      cornerCurve: "continuous",
    },
  }),
  value: ({ tokens, state }) => ({
    text: textStyle(tokens, "body", state.value === null ? tokens.colors.muted : tokens.colors.fieldForeground),
  }),
  picker: ({ variant, tokens }) => ({
    layout: variant === "wheels" ? { alignSelf: "stretch", minHeight: 216 }
      : variant === "compact" ? { alignSelf: "flex-start", minHeight: tokens.control.md, minWidth: 44 }
        : { alignSelf: "stretch" },
  }),
};

export function useTimePickerPart(props: PartProps<TimePickerPart>, defaultPart: TimePickerPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

/** Only `field` presents a picker with a draft; the other variants commit each change. */
function isPresented(variant: TimePickerVariant) {
  return variant === "field";
}

function intervalOf(props: TimePickerProps): MinuteInterval {
  const interval = props.minuteInterval ?? 1;
  return minuteIntervals.includes(interval) ? interval : 1;
}

function useTimePicker(props: TimePickerProps) {
  const settle = useSettleChange();
  const current = useRef(props);
  useLayoutEffect(() => {
    current.current = props;
  });
  const variant = props.variant ?? "field";
  const seconds = !!props.seconds;
  const [draftStore] = useState(() => createSnapshotStore<CivilTime | null>(null));
  const [value] = useState(() => createValueStore(() => current.current, null));
  const api = useMemo<TimePickerActions>(() => {
    const options = () => current.current;
    const interval = () => intervalOf(options());
    const read = () => (options().value === undefined ? value.get() : options().value ?? null);
    const accepts = (time: CivilTime) => {
      const withSeconds = !!options().seconds;
      const normalized = normalizeTime(fullTime(time), withSeconds);
      if (!normalized || !timeInBounds(normalized, options())) return null;
      if (snapToInterval(normalized, interval(), withSeconds) !== normalized) return null;
      return normalized;
    };
    async function commit(time: CivilTime, source: ActionSource): Promise<ActionStatus> {
      const change = value.change(time, source);
      return change === "requested" ? settle(change, time, read) : change;
    }
    return {
      open(source = "api") {
        if (options().disabled) return "disabled";
        if (!isPresented(options().variant ?? "field")) return "accepted";
        if (draftStore.getSnapshot() !== null) return "accepted";
        const withSeconds = !!options().seconds;
        const selected = read();
        const start = selected
          ? nearestTime(selected, interval(), options(), withSeconds)
          : initialTime(new Date(), interval(), options(), withSeconds);
        if (start === null) return "refused";
        if (source === "user") impact("light");
        draftStore.set(start);
        return "accepted";
      },
      async setTime(time, source = "api") {
        if (options().disabled) return "disabled";
        if (!isCivilTime(time)) return "refused";
        const normalized = accepts(time);
        if (!normalized) return "refused";
        if (isPresented(options().variant ?? "field")) {
          if (draftStore.getSnapshot() === null) return "unavailable";
          draftStore.set(normalized);
          return "accepted";
        }
        return commit(normalized, source);
      },
      async confirm(source = "api") {
        if (options().disabled) return "disabled";
        const draft = draftStore.getSnapshot();
        if (draft === null) return "unavailable";
        if (accepts(draft) !== draft) return "refused";
        const status = await commit(draft, source);
        if (draftStore.getSnapshot() === draft && status === "accepted") draftStore.set(null);
        return status;
      },
      cancel() {
        if (draftStore.getSnapshot() === null) return "unavailable";
        draftStore.set(null);
        return "accepted";
      },
    };
  }, [value, draftStore, settle]);
  useLayoutEffect(() => props.api?.attach(api), [props.api, api]);

  const draft = useValueSnapshot(draftStore);
  const local = useValueSnapshot(value.snapshot);
  const selected = props.value === undefined ? local : props.value;
  const locale = props.locale ?? runtimeLocale();
  const hourCycle = props.hourCycle ?? hourCycleFor(locale);
  const state: TimePickerState = {
    open: isPresented(variant) ? draft !== null : true,
    disabled: !!props.disabled || timeWindow(intervalOf(props), props, seconds) === null,
    variant,
    value: selected,
    draft,
  };
  const displayValue = selected ? formatTime(selected, locale, hourCycle, seconds) : props.placeholder;
  // A native move is projected onto the allowed times before drafting or committing.
  const onNativeTime = (time: string) => {
    const options = current.current;
    const withSeconds = !!options.seconds;
    const normalized = normalizeTime(time, withSeconds);
    if (options.disabled || !normalized) return false;
    const snapped = nearestTime(normalized, intervalOf(options), options, withSeconds);
    if (snapped === null) return false;
    if (isPresented(options.variant ?? "field")) {
      if (draftStore.getSnapshot() === null) return false;
      draftStore.set(snapped);
      return true;
    }
    void commitUserTime(snapped);
    return true;
  };
  const commitUserTime = async (time: CivilTime) => {
    const status = await api.setTime(time, "user");
    if (status === "accepted") selectionChanged();
  };
  return { api, state, displayValue, locale, hourCycle, onNativeTime };
}

function Root(props: TimePickerProps) {
  const { tokens } = useTheme();
  const { api, state, displayValue, locale, hourCycle, onNativeTime } = useTimePicker(props);
  const appearance = usePartStyles<TimePickerPart, TimePickerVariant, TimePickerSize, TimePickerState>(
    tokens, state.variant, props.size ?? "regular", state, defaults, props.styles, "timePicker",
  );
  const stableNativeTime = useStableCallback(onNativeTime);
  const instance = useShallowStable({
    props: useShallowStable(props),
    api,
    displayValue,
    locale,
    hourCycle,
    onNativeTime: stableNativeTime,
    ...appearance,
  } satisfies Instance);
  const root = appearance.style("root");
  const embedded = !isPresented(state.variant);
  return (
    <parts.Provider instance={instance}>
      <View layout={root.layout} style={root.style}>
        {props.children ?? (
          <>
            <Label />
            {embedded ? <Picker /> : <Trigger />}
          </>
        )}
      </View>
      <TimePickerAgent instance={instance} />
      {state.open && !embedded && (
        <AgentPresentation>
          <TimePickerAgent instance={instance} popup />
        </AgentPresentation>
      )}
    </parts.Provider>
  );
}

const isTimeArg = (input: unknown): input is CivilTime => isCivilTime(input);

function TimePickerAgent({ instance, popup = false }: { instance: Instance; popup?: boolean }) {
  const { props, api, displayValue, context: { state } } = instance;
  const embedded = !isPresented(state.variant);
  useAgentControl(props.agentId, {
    component: "TimePicker",
    role: popup ? "dialog" : embedded ? "adjustable" : "button",
    name: props.label,
    text: displayValue,
    value: popup ? state.draft : state.value,
    state: { disabled: state.disabled },
    actions: popup
      ? {
          setTime: action(isTimeArg, (time, source) => api.setTime(time, source)),
          confirm: action(noArgs, (_, source) => api.confirm(source)),
          cancel: action(noArgs, (_, source) => api.cancel(source)),
        }
      : embedded
        ? { setTime: action(isTimeArg, (time, source) => api.setTime(time, source)) }
        : { open: action(noArgs, (_, source) => api.open(source)) },
  });
  return null;
}

/** The native control: a field button for `field`, the control itself for the other variants. */
function Host({ part }: { part: TimePickerPart }) {
  const [, remeasure] = useReducer((revision: number) => revision + 1, 0);
  const { instance } = parts.usePart({ part }, part);
  const { layout, style, text } = instance.style(part);
  const valueStyle = instance.style("value").text;
  const { tokens, scheme, reducedMotion } = useTheme();
  const { props: picker, context: { state }, api, displayValue } = instance;
  const onOpen = useStableCallback(() => { api.open("user"); });
  const onCancel = useStableCallback(() => { api.cancel("user"); });
  const onConfirm = useStableCallback((time: string) => {
    if (instance.onNativeTime(time)) void api.confirm("user");
  });
  const interval = intervalOf(picker);
  const seconds = !!picker.seconds;
  const window = picker.minimum || picker.maximum ? timeWindow(interval, picker, seconds) : null;
  const selected = isPresented(state.variant) ? state.draft : state.value;
  const shown = selected && nearestTime(selected, interval, picker, seconds);
  return (
    <TimePickerHost
      variant={state.variant}
      open={state.open && !state.disabled && isPresented(state.variant)}
      disabled={state.disabled}
      label={picker.label}
      hint={picker.hint}
      displayValue={displayValue}
      textColor={processColor(text?.color ?? valueStyle?.color ?? tokens.colors.fieldForeground) as number}
      tintColor={processColor(tokens.colors.accent) as number}
      fontAsset={text?.font ?? valueStyle?.font}
      fontWeight={text?.fontWeight ?? valueStyle?.fontWeight}
      fontSize={hostFontSize(text, valueStyle) ?? 17}
      onIntrinsicSizeChange={remeasure}
      time={shown ? fullTime(shown) : undefined}
      minimum={window ? timeFromSeconds(window.first, true) : undefined}
      maximum={window ? timeFromSeconds(window.last, true) : undefined}
      minuteInterval={interval}
      seconds={seconds}
      hourCycle={instance.hourCycle}
      locale={instance.locale}
      inputMode={picker.inputMode ?? "dial"}
      confirmLabel={picker.confirmLabel}
      cancelLabel={picker.cancelLabel}
      hourLabel={picker.hourLabel ?? picker.label}
      minuteLabel={picker.minuteLabel ?? picker.label}
      secondLabel={picker.secondLabel ?? picker.label}
      dark={scheme === "dark"}
      animatePresentation={!reducedMotion}
      layout={layout}
      style={style}
      onOpen={onOpen}
      onCancel={onCancel}
      onTime={instance.onNativeTime}
      onConfirm={onConfirm}
    />
  );
}

function Trigger(props: PartProps<TimePickerPart>) {
  return <Host part={props.part ?? "trigger"} />;
}

function Picker(props: PartProps<TimePickerPart>) {
  return <Host part={props.part ?? "picker"} />;
}

type TextPartProps = PartProps<TimePickerPart> & { children?: string };

function FieldText({ name, children, ...props }: TextPartProps & { name: "label" | "value" }) {
  const { instance } = parts.usePart(props, name);
  const { text, ...view } = useTimePickerPart(props, name);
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

export const TimePicker = { Root, Label, Trigger, Value, Picker };
