import { memo, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Text, View } from "nitro-ui-renderer";
import { action, noArgs, useAgentControl } from "../../agent";
import { useStableCallback, type ActionSource, type ActionStatus, type Controller, type ValueOptions } from "../../core";
import { createSnapshotStore, createValueStore, useValueSnapshot } from "../../core/value-store";
import { useSettleChange } from "../../core/use-settle-change";
import { impact } from "../../native/actions/haptics";
import { Icon } from "../../native/icon";
import { Semantics } from "../../native/semantics";
import type { NativeSemanticsView } from "../../native/semantics/NativeSemanticsView.nitro";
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
import { IconButton } from "../icon-button";
import { Calendar } from "../calendar/calendar";
import type { CivilDate, Weekday } from "../calendar/civil";
import {
  compileRules,
  formatRangeSummary,
  isValueAllowed,
  nightsIn,
  parseRangeValue,
  sameRange,
  type CalendarPreset,
  type DateRange,
  type DayContent,
  type DayRules,
} from "../calendar/engine";
import { resolveCalendarLocale } from "../calendar/locale";
import {
  dateRangePickerPrimitive,
  isCompleteRange,
  type CompleteDateRange,
  type DateRangePickerActions,
  type DateRangePickerPresentation,
  type DateRangePickerState,
} from "./primitive";

export type DateRangePickerPart = (typeof dateRangePickerPrimitive.parts)[number];
export type DateRangePickerSize = "compact" | "regular";
export type DateRangePickerStyles = PartStyles<
  DateRangePickerPart, DateRangePickerPresentation, DateRangePickerSize, DateRangePickerState
>;

export type DateRangePickerProps = Omit<ValueOptions<CompleteDateRange | null>, "onValueCommit"> &
  DayRules & {
    label: string;
    /** Field text before a range is chosen. */
    placeholder: string;
    /** The first and last day's names, e.g. "Check-in" and "Check-out". */
    startLabel: string;
    endLabel: string;
    /** The sheet's commit button, e.g. "Save". */
    confirmLabel: string;
    /** The sheet's close button. */
    cancelLabel: string;
    /** The sheet's clear button; it renders only when given. */
    clearLabel?: string;
    hint?: string;
    /** `sheet` (a field that opens a bottom sheet; default) or `inline` (the calendar in place). */
    presentation?: DateRangePickerPresentation;
    locale?: string;
    firstWeekday?: Weekday;
    today?: CivilDate;
    minNights?: number;
    maxNights?: number;
    presets?: readonly CalendarPreset[];
    formatNights?: (nights: number) => string;
    getDayContent?: (date: CivilDate) => DayContent | undefined;
    startPlaceholder?: string;
    endPlaceholder?: string;
    todayLabel?: string;
    inRangeLabel?: string;
    unavailableLabel?: string;
    minNightsMessage?: string;
    /** Page buttons of the inline calendar. */
    previousLabel?: string;
    nextLabel?: string;
    size?: DateRangePickerSize;
    styles?: DateRangePickerStyles;
    api?: Controller<DateRangePickerActions>;
    agentId?: string;
    children?: ReactNode;
  };

type Draft = DateRange | null;

type Instance = {
  context: StyleContext<DateRangePickerPresentation, DateRangePickerSize, DateRangePickerState>;
  style: PartStyleResolver<DateRangePickerPart>;
  props: DateRangePickerProps;
  api: DateRangePickerActions;
  displayValue: string;
  setDraft(range: Draft): void;
  bindTrigger(view: NativeSemanticsView | null): void;
  trigger: NativeSemanticsView | undefined;
};

const parts = createParts<DateRangePickerPart, Instance>("DateRangePicker");

const defaults: DateRangePickerStyles = {
  root: ({ tokens }) => ({ layout: { gap: tokens.spacing.sm } }),
  label: ({ tokens }) => ({ text: textStyle(tokens, "headline") }),
  trigger: ({ tokens, size, state }) => ({
    layout: {
      minHeight: size === "compact" ? tokens.control.md : tokens.control.lg,
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.sm,
      paddingHorizontal: tokens.spacing.md,
      borderWidth: 1,
    },
    style: {
      background: state.disabled ? tokens.colors.surfaceSecondary : tokens.colors.fieldBackground,
      borderColor: state.open ? tokens.colors.focus : tokens.colors.fieldBorder,
      cornerRadius: tokens.radius.field,
      cornerCurve: "continuous",
      opacity: state.disabled ? tokens.opacity.disabled : 1,
    },
  }),
  value: ({ tokens, state }) => ({
    layout: { flex: 1 },
    text: { ...textStyle(tokens, "body", state.value ? tokens.colors.fieldForeground : tokens.colors.muted), numberOfLines: 1 },
  }),
  sheetTitle: ({ tokens }) => ({ layout: { flex: 1 }, text: textStyle(tokens, "title3", tokens.colors.foreground) }),
};

export function useDateRangePickerPart(props: PartProps<DateRangePickerPart>, defaultPart: DateRangePickerPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

function useDateRangePicker(props: DateRangePickerProps) {
  const settle = useSettleChange();
  const current = useRef(props);
  useLayoutEffect(() => {
    current.current = props;
  });
  const presentation = props.presentation ?? "sheet";
  const [value] = useState(() => createValueStore(() => current.current, null));
  // The sheet's draft; `undefined` while the sheet is closed.
  const [draftStore] = useState(() => createSnapshotStore<{ range: Draft } | undefined>(undefined));
  const [inlineDraft, setInlineDraft] = useState<{
    range: DateRange;
    ownerValue: DateRangePickerProps["value"];
  } | null>(null);

  const api = useMemo<DateRangePickerActions>(() => {
    const read = () => (current.current.value === undefined ? value.get() : current.current.value);
    const rules = () => compileRules({ ...current.current });
    async function commit(range: CompleteDateRange | null, source: ActionSource): Promise<ActionStatus> {
      if (sameRange(range, read())) return "accepted";
      const status = value.change(range, source);
      if (status !== "requested") return status;
      const settled = await settle(status, range, read);
      return settled === "refused" && sameRange(read(), range) ? "accepted" : settled;
    }
    return {
      open(source = "api") {
        if (current.current.disabled) return "disabled";
        if ((current.current.presentation ?? "sheet") === "inline") return "accepted";
        if (draftStore.getSnapshot()) return "accepted";
        if (source === "user") impact("light");
        draftStore.set({ range: read() });
        return "accepted";
      },
      async setRange(range, source = "api") {
        if (current.current.disabled) return "disabled";
        if (range !== null && !isValueAllowed("range", range, rules())) return "refused";
        if ((current.current.presentation ?? "sheet") === "inline") {
          if (range !== null && !isCompleteRange(range)) return "refused";
          setInlineDraft(null);
          return commit(range, source);
        }
        if (!draftStore.getSnapshot()) return "unavailable";
        draftStore.set({ range });
        return "accepted";
      },
      async confirm(source = "api") {
        if (current.current.disabled) return "disabled";
        const session = draftStore.getSnapshot();
        if (!session) return "unavailable";
        const range = session.range;
        if (range !== null && (!isCompleteRange(range) || !isValueAllowed("range", range, rules()))) return "refused";
        const status = await commit(range, source);
        if (status === "accepted" && draftStore.getSnapshot() === session) draftStore.set(undefined);
        return status;
      },
      cancel() {
        if (!draftStore.getSnapshot()) return "unavailable";
        draftStore.set(undefined);
        return "accepted";
      },
    };
  }, [value, draftStore, settle]);
  useLayoutEffect(() => props.api?.attach(api), [props.api, api]);

  const session = useValueSnapshot(draftStore);
  const local = useValueSnapshot(value.snapshot);
  const committed = props.value === undefined ? local : props.value;
  // Keep the first tap only while the owner still holds the selection it started from.
  const matchesOwner = inlineDraft !== null
    && (inlineDraft.ownerValue === undefined) === (props.value === undefined)
    && sameRange(inlineDraft.ownerValue, props.value);
  if (inlineDraft && !matchesOwner) setInlineDraft(null);
  const shownInline = matchesOwner ? inlineDraft.range : committed;
  const draft = presentation === "inline" ? shownInline : session?.range ?? null;
  const setDraft = (range: Draft) => {
    if (presentation === "inline") {
      if (range && range.end === null) {
        setInlineDraft({ range, ownerValue: props.value });
      } else {
        void api.setRange(range as CompleteDateRange | null, "user");
      }
      return;
    }
    if (draftStore.getSnapshot()) draftStore.set({ range });
  };
  const state: DateRangePickerState = {
    open: presentation === "inline" || session !== undefined,
    disabled: !!props.disabled,
    presentation,
    value: committed,
    draft,
  };
  const names = resolveCalendarLocale(props.locale, props.firstWeekday);
  const nights = nightsIn(committed);
  const displayValue = committed
    ? [formatRangeSummary(committed, names), nights !== null && props.formatNights ? props.formatNights(nights) : null]
      .filter(Boolean).join(" · ")
    : props.placeholder;
  return { api, state, draft, setDraft, displayValue };
}

function Root(props: DateRangePickerProps) {
  const { tokens } = useTheme();
  const { api, state, setDraft, displayValue } = useDateRangePicker(props);
  const [trigger, setTrigger] = useState<NativeSemanticsView | undefined>();
  const bindTrigger = useStableCallback((view: NativeSemanticsView | null) => setTrigger(view ?? undefined));
  const appearance = usePartStyles<DateRangePickerPart, DateRangePickerPresentation, DateRangePickerSize, DateRangePickerState>(
    tokens, state.presentation, props.size ?? "regular", state, defaults, props.styles, "dateRangePicker",
  );
  const stableSetDraft = useStableCallback(setDraft);
  const instance = useShallowStable({
    props: useShallowStable(props),
    api,
    displayValue,
    setDraft: stableSetDraft,
    bindTrigger,
    trigger,
    ...appearance,
  } satisfies Instance);
  const root = appearance.style("root");
  const inline = state.presentation === "inline";
  return (
    <parts.Provider instance={instance}>
      <View layout={root.layout} style={root.style}>
        {props.children ?? (
          <>
            <Label />
            {inline ? <RangeCalendar /> : <Trigger />}
          </>
        )}
      </View>
      {!inline && <RangeSheet />}
      <PickerAgent instance={instance} />
    </parts.Provider>
  );
}

const isRangeText = (input: unknown): input is string | null => input === null || typeof input === "string";

function PickerAgent({ instance }: { instance: Instance }) {
  const { props, api, displayValue, context: { state } } = instance;
  const valueText = state.value ? `${state.value.start}/${state.value.end}` : null;
  useAgentControl(props.agentId, {
    component: "DateRangePicker",
    role: "button",
    name: props.label,
    text: displayValue,
    value: valueText,
    state: { disabled: state.disabled },
    actions: state.presentation === "inline"
      ? {
          setRange: action(isRangeText, (input, source) => {
            const range = parseRangeValue(input);
            return range === undefined || (range !== null && range.end === null)
              ? "refused"
              : api.setRange(range as CompleteDateRange | null, source);
          }),
        }
      : { open: action(noArgs, (_, source) => api.open(source)) },
  });
  return null;
}

function SheetAgent({ instance }: { instance: Instance }) {
  const { props, api, context: { state } } = instance;
  const draft = state.draft;
  useAgentControl(props.agentId ? `${props.agentId}:sheet` : undefined, {
    component: "DateRangePicker",
    role: "dialog",
    name: props.label,
    value: draft ? `${draft.start}/${draft.end ?? ""}` : null,
    state: { disabled: state.disabled },
    actions: {
      setRange: action(isRangeText, (input, source) => {
        const range = parseRangeValue(input);
        return range === undefined ? "refused" : api.setRange(range as CompleteDateRange | null, source);
      }),
      confirm: action(noArgs, (_, source) => api.confirm(source)),
      cancel: action(noArgs, (_, source) => api.cancel(source)),
    },
  });
  return null;
}

function Trigger(props: PartProps<DateRangePickerPart>) {
  const { instance, part } = parts.usePart(props, "trigger");
  const { layout, style } = instance.style(part);
  const valueStyle = instance.style("value");
  const { tokens } = useTheme();
  const { props: picker, context: { state }, displayValue, api } = instance;
  const open = useStableCallback(() => { api.open("user"); });
  return (
    <Semantics
      ref={instance.bindTrigger}
      role="button"
      label={picker.label}
      value={displayValue}
      hint={picker.hint}
      disabled={state.disabled}
      onActivate={open}
      layout={layout}
      style={style}
    >
      <Icon symbol="calendar" size={18} color={tokens.colors.muted} />
      <Text isUserInteractionEnabled={false} layout={valueStyle.layout} {...valueStyle.text}>{displayValue}</Text>
    </Semantics>
  );
}

function TextPart({ name, children, ...props }: PartProps<DateRangePickerPart> & { name: "label" | "value"; children?: string }) {
  const { instance } = parts.usePart(props, name);
  const { text, ...view } = useDateRangePickerPart(props, name);
  return <Text {...view} {...text}>{children ?? (name === "label" ? instance.props.label : instance.displayValue)}</Text>;
}

function Label(props: PartProps<DateRangePickerPart> & { children?: string }) {
  return <TextPart {...props} name="label" />;
}

function Value(props: PartProps<DateRangePickerPart> & { children?: string }) {
  return <TextPart {...props} name="value" />;
}

/** The calendar both presentations share: range mode, presets, the rules and labels of the picker. */
const RangeCalendar = memo(function RangeCalendar({ sheet = false }: { sheet?: boolean }) {
  const { instance } = parts.usePart({}, "root");
  const { props: picker, context: { state }, setDraft } = instance;
  const onConfirm = useStableCallback(() => { void instance.api.confirm("user"); });
  const onValueChange = useStableCallback((range: DateRange | null) => setDraft(range));
  return (
    <Calendar.Root
      mode="range"
      label={picker.label}
      layout={sheet ? "months" : "paged"}
      value={state.draft}
      onValueChange={onValueChange}
      onConfirm={sheet ? onConfirm : undefined}
      disabled={state.disabled}
      locale={picker.locale}
      firstWeekday={picker.firstWeekday}
      today={picker.today}
      minimum={picker.minimum}
      maximum={picker.maximum}
      disabledDates={picker.disabledDates}
      isDateDisabled={picker.isDateDisabled}
      unavailableDates={picker.unavailableDates}
      isDateUnavailable={picker.isDateUnavailable}
      disabledWeekdays={picker.disabledWeekdays}
      minNights={picker.minNights}
      maxNights={picker.maxNights}
      presets={picker.presets}
      formatNights={picker.formatNights}
      getDayContent={picker.getDayContent}
      startLabel={picker.startLabel}
      endLabel={picker.endLabel}
      startPlaceholder={picker.startPlaceholder}
      endPlaceholder={picker.endPlaceholder}
      todayLabel={picker.todayLabel}
      inRangeLabel={picker.inRangeLabel}
      unavailableLabel={picker.unavailableLabel}
      minNightsMessage={picker.minNightsMessage}
      previousLabel={sheet ? undefined : picker.previousLabel}
      nextLabel={sheet ? undefined : picker.nextLabel}
      clearLabel={sheet ? picker.clearLabel : undefined}
      confirmLabel={sheet ? picker.confirmLabel : undefined}
      agentId={picker.agentId ? `${picker.agentId}:calendar` : undefined}
    />
  );
});

function RangeSheet() {
  const { instance } = parts.usePart({}, "root");
  const { props: picker, context: { state }, api } = instance;
  const title = instance.style("sheetTitle");
  const dismiss = useStableCallback(() => { api.cancel("user"); });
  return (
    <Calendar.Sheet open={state.open} label={picker.label} onDismiss={dismiss} returnFocus={instance.trigger}>
      {state.open && (
        <>
          <View layout={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Semantics role="text" heading label={picker.label} layout={title.layout}>
              <Text {...title.text}>{picker.label}</Text>
            </Semantics>
            <IconButton.Root label={picker.cancelLabel} icon="xmark" size="sm" onPress={dismiss} />
          </View>
          <RangeCalendar sheet />
          <SheetAgent instance={instance} />
        </>
      )}
    </Calendar.Sheet>
  );
}

export const DateRangePicker = { Root, Label, Trigger, Value };
