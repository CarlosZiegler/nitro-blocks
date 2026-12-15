import { memo, useContext, useMemo, type ReactNode } from "react";
import { processColor, Text, View } from "nitro-ui-renderer";
import { action, AgentScope, noArgs, useAgentControl } from "../../agent";
import { useStableCallback } from "../../core";
import { Semantics } from "../../native/semantics";
import { Icon } from "../../native/icon";
import {
  createParts,
  usePartStyles,
  useShallowStable,
  type PartProps,
  type PartStyleResolver,
  type StyleContext,
} from "../../parts";
import { textStyle, useTheme, type ResolvedThemeTokens } from "../../theme";
import { hostThemeFontSize } from "../../theme/dynamic-type";
import { Button } from "../button";
import { Chip } from "../chip";
import { IconButton } from "../icon-button";
import { isCivilDate, parts as dateParts, type CivilDate } from "./civil";
import {
  canExpandPreset,
  formatRangeValue,
  parseRangeValue,
  resolvePreset,
  sameRange,
  type CalendarLayout,
  type CalendarValue,
  type DateRange,
  type DayTone,
} from "./engine";
import { formatField, formatMonthTitle, formatShortDate } from "./locale";
import { CalendarHost } from "./native-calendar";
import type { CalendarActions, CalendarState } from "./primitive";
import type { CalendarPart, CalendarProps, CalendarSize, CalendarStyles } from "./types";
import { useCalendar, type CalendarModel } from "./use-calendar";
import { CalendarSheet, CalendarSurface } from "./calendar-sheet";

type Instance = {
  context: StyleContext<CalendarLayout, CalendarSize, CalendarState>;
  style: PartStyleResolver<CalendarPart>;
  props: CalendarProps;
  model: CalendarModel;
};

const parts = createParts<CalendarPart, Instance>("Calendar");

const defaults: CalendarStyles = {
  root: ({ tokens, variant }) => ({ layout: variant === "months" ? { gap: tokens.spacing.md, flex: 1 } : { gap: tokens.spacing.md } }),
  header: ({ tokens }) => ({ layout: { flexDirection: "row", alignItems: "center", gap: tokens.spacing.sm } }),
  headerItem: ({ tokens }) => ({
    layout: { flex: 1, minHeight: 56, paddingHorizontal: tokens.spacing.md, paddingVertical: tokens.spacing.sm, justifyContent: "center", gap: 2, borderWidth: 1.5 },
    style: { background: tokens.colors.surfaceSecondary, cornerRadius: tokens.radius.field, cornerCurve: "continuous", borderColor: tokens.colors.surfaceSecondary },
  }),
  headerLabel: ({ tokens }) => ({ text: textStyle(tokens, "caption1", tokens.colors.muted) }),
  headerValue: ({ tokens }) => ({ text: { ...textStyle(tokens, "headline", tokens.colors.foreground), numberOfLines: 1 } }),
  navigation: ({ tokens }) => ({
    layout: { flexDirection: "row", alignItems: "center", gap: tokens.spacing.xs, minHeight: 44 },
  }),
  title: ({ tokens }) => ({ layout: { flex: 1 }, text: { ...textStyle(tokens, "title3", tokens.colors.foreground), numberOfLines: 1 } }),
  grid: ({ variant }) => ({ layout: variant === "months" ? { flex: 1, minHeight: 320 } : { alignSelf: "stretch" } }),
  presets: ({ tokens }) => ({ layout: { flexDirection: "row", flexWrap: "wrap", gap: tokens.spacing.sm } }),
  flexibility: ({ tokens }) => ({ layout: { flexDirection: "row", flexWrap: "wrap", gap: tokens.spacing.sm } }),
  summary: ({ tokens, state }) => ({
    text: textStyle(tokens, "subheadline", state.hasValue ? tokens.colors.foreground : tokens.colors.muted),
  }),
  footer: ({ tokens }) => ({
    layout: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: tokens.spacing.md, paddingTop: tokens.spacing.sm },
  }),
  clear: () => ({}),
  confirm: () => ({}),
};

export function useCalendarPart(props: PartProps<CalendarPart>, defaultPart: CalendarPart) {
  const { instance, part } = parts.usePart(props, defaultPart);
  return instance.style(part);
}

/** The value as one string for agents: a day, days joined by commas, or an ISO interval. */
export function calendarValueText(value: CalendarValue): string | null {
  if (value === null) return null;
  if (Array.isArray(value)) return value.length ? value.join(",") : null;
  if (typeof value === "object") return formatRangeValue(value as DateRange);
  return value as string;
}

function parseAgentValue(mode: CalendarProps["mode"], input: unknown): CalendarValue | undefined {
  if (mode === "range") return parseRangeValue(input);
  if (mode === "multiple") {
    if (input === null || input === "") return [];
    if (typeof input !== "string") return undefined;
    const dates = input.split(",").map((item) => item.trim());
    return dates.every(isCivilDate) ? (dates as CivilDate[]) : undefined;
  }
  if (input === null || input === "") return null;
  return isCivilDate(input) ? input : undefined;
}

const isString = (input: unknown): input is string => typeof input === "string";
const isDateArg = (input: unknown): input is CivilDate => isCivilDate(input);
const isValueArg = (input: unknown): input is string | null => input === null || typeof input === "string";

function Root(props: CalendarProps) {
  const { tokens } = useTheme();
  const model = useCalendar(props);
  const appearance = usePartStyles<CalendarPart, CalendarLayout, CalendarSize, CalendarState>(
    tokens, model.state.layout, props.size ?? "regular", model.state, defaults, props.styles, "calendar",
  );
  const instance = useShallowStable({ props: useShallowStable(props), model, ...appearance } satisfies Instance);
  const root = appearance.style("root");
  const { layout, mode } = model.state;
  const hasNavigation = !!props.previousLabel && !!props.nextLabel && layout !== "months";
  return (
    <parts.Provider instance={instance}>
      <View layout={root.layout} style={root.style}>
        {props.children ?? (
          <>
            {mode === "range" && layout !== "week" && <Header />}
            {props.presets?.length ? <Presets /> : null}
            {hasNavigation && <Navigation />}
            <Grid />
            {props.flexibilityOptions?.length ? <Flexibility /> : null}
            {(props.clearLabel || props.confirmLabel) && (
              <Footer>
                {props.clearLabel ? <Clear /> : <Summary />}
                {props.confirmLabel && <Confirm />}
              </Footer>
            )}
          </>
        )}
      </View>
      <CalendarAgent instance={instance} />
    </parts.Provider>
  );
}

function CalendarAgent({ instance }: { instance: Instance }) {
  const { props, model } = instance;
  const api = model.api;
  const mode = props.mode;
  useAgentControl(props.agentId, {
    component: "Calendar",
    role: "grid",
    name: props.label,
    text: [model.summary, model.nightsText].filter(Boolean).join(", ") || undefined,
    value: calendarValueText(model.value),
    state: { disabled: model.state.disabled },
    options: [
      ...(props.presets ?? []).map((preset) => ({ key: `preset:${preset.id}`, name: preset.label })),
      ...(props.flexibilityOptions ?? []).map((option) => ({ key: `flexibility:${option.id}`, name: option.label })),
    ],
    actions: {
      select: action(isDateArg, (date, source) => api.select(date, source)),
      setValue: action(isValueArg, (input, source) => {
        const parsed = parseAgentValue(mode, input);
        return parsed === undefined ? "refused" : api.setValue(parsed, source);
      }),
      clear: action(noArgs, (_, source) => api.clear(source)),
      showDate: action(isDateArg, (date, source) => api.showDate(date, source)),
      nextPage: action(noArgs, (_, source) => api.nextPage(source)),
      previousPage: action(noArgs, (_, source) => api.previousPage(source)),
      ...(props.presets?.length ? { applyPreset: action(isString, (id, source) => api.applyPreset(id, source)) } : {}),
      ...(props.flexibilityOptions?.length
        ? { setFlexibility: action(isString, (id, source) => api.setFlexibility(id, source)) }
        : {}),
      ...(props.onConfirm ? { confirm: action(noArgs, (_, source) => api.confirm(source)) } : {}),
    },
  });
  return null;
}

const toneColor = (tokens: ResolvedThemeTokens, tone: DayTone) => {
  const colors = tokens.colors;
  const value = tone === "default" ? colors.foreground
    : tone === "muted" ? colors.muted
      : tone === "accent" ? colors.accent
        : tone === "success" ? colors.success
          : tone === "warning" ? colors.warning
            : colors.danger;
  return processColor(value) as number;
};

function Grid(props: PartProps<CalendarPart>) {
  const { instance, part } = parts.usePart(props, "grid");
  const { layout, style } = instance.style(part);
  const { tokens, reducedMotion } = useTheme();
  const { props: calendar, model } = instance;
  const surface = useContext(CalendarSurface);
  const { names, marks, state, value, anchor, endWindow } = model;
  const mode = state.mode;
  const range = mode === "range" ? (value as DateRange | null) : null;
  const selectedDates = mode === "multiple" ? (value as readonly CivilDate[])
    : mode === "single" && value ? [value as CivilDate] : [];
  const colors = useMemo(() => ({
    accentColor: processColor(tokens.colors.accent) as number,
    accentForegroundColor: processColor(tokens.colors.accentForeground) as number,
    rangeColor: processColor(tokens.colors.accentSoft) as number,
    rangeForegroundColor: processColor(tokens.colors.accentSoftForeground) as number,
    foregroundColor: processColor(tokens.colors.foreground) as number,
    mutedColor: processColor(tokens.colors.muted) as number,
    todayColor: processColor(tokens.colors.accent) as number,
    surfaceColor: processColor(surface ?? tokens.colors.background) as number,
    separatorColor: processColor(tokens.colors.separator) as number,
  }), [tokens, surface]);
  const markColors = useMemo(() => ({
    subtitles: marks.subtitleTones.map((tone) => toneColor(tokens, tone)),
    dots: marks.dotTones.map((tone) => toneColor(tokens, tone)),
  }), [marks, tokens]);
  const onSelectDay = useStableCallback(model.onNativeSelect);
  const onVisibleRangeChange = useStableCallback(model.onNativeWindow);
  const onPageChange = useStableCallback(model.onNativePage);
  const spring = tokens.motion.spring.snappy;
  return (
    <CalendarHost
      layout={layout}
      style={style}
      layoutMode={state.layout}
      selectionMode={mode}
      firstWeekday={names.firstWeekday}
      today={state.today}
      minimum={calendar.minimum}
      maximum={calendar.maximum}
      disabledWeekdays={calendar.disabledWeekdays ?? []}
      anchorDate={anchor.date}
      anchorRevision={anchor.revision}
      animateAnchor={anchor.animate && !reducedMotion}
      selectedDates={selectedDates}
      rangeStart={range?.start}
      rangeEnd={range?.end ?? undefined}
      rangeEndFirst={endWindow?.first}
      rangeEndLast={endWindow?.last ?? undefined}
      markDates={marks.dates}
      markFlags={marks.flags}
      markSubtitles={marks.subtitles}
      markSubtitleColors={markColors.subtitles}
      markDotCounts={marks.dotCounts}
      markDotColors={markColors.dots}
      markAccessibility={marks.accessibility}
      marksRevision={model.marksRevision}
      weekdaySymbols={state.layout === "week" ? names.weekdaysShort : names.weekdaysNarrow}
      weekdayNames={names.weekdaysLong}
      monthNames={names.monthsLong}
      monthTitlePattern={names.monthTitlePattern}
      dayLabelPattern={names.dayLabelPattern}
      label={calendar.label}
      todayLabel={calendar.todayLabel ?? ""}
      selectedLabel={calendar.selectedLabel ?? ""}
      startLabel={calendar.mode === "range" ? calendar.startLabel : ""}
      endLabel={calendar.mode === "range" ? calendar.endLabel : ""}
      inRangeLabel={calendar.inRangeLabel ?? ""}
      unavailableLabel={calendar.unavailableLabel ?? ""}
      showsWeekdays
      showsMonthTitles={state.layout === "months" || (state.layout === "paged" && !(calendar.previousLabel && calendar.nextLabel))}
      showsSubtitles={calendar.showsSubtitles ?? !!calendar.getDayContent}
      fontSize={hostThemeFontSize(tokens, tokens.text.body.fontSize)}
      {...colors}
      reducedMotion={reducedMotion || !!state.disabled}
      springDuration={spring.duration}
      springDamping={spring.dampingRatio}
      onSelectDay={state.disabled ? undefined : onSelectDay}
      onVisibleRangeChange={onVisibleRangeChange}
      onPageChange={onPageChange}
    />
  );
}

/** "Sat, Jun 13" for the header, or the short date when Intl cannot name the weekday. */
function headerDate(model: CalendarModel, date: CivilDate) {
  return formatField(model.names.locale, date, { weekday: "short", month: "short", day: "numeric" })
    ?? formatShortDate(model.names, date);
}

function Header(props: PartProps<CalendarPart> & { children?: ReactNode }) {
  const { instance } = parts.usePart(props, "header");
  const { layout, style } = useCalendarPart(props, "header");
  const { tokens } = useTheme();
  if (instance.props.mode !== "range") return null;
  return (
    <View layout={layout} style={style}>
      {props.children ?? (
        <>
          <HeaderItem edge="start" />
          <Icon symbol="chevron.right" size={14} color={tokens.colors.muted} />
          <HeaderItem edge="end" />
        </>
      )}
    </View>
  );
}

const HeaderItem = memo(function HeaderItem({ edge, ...props }: PartProps<CalendarPart> & { edge: "start" | "end" }) {
  const { instance, part } = parts.usePart(props, "headerItem");
  const item = instance.style(part);
  const labelStyle = instance.style("headerLabel");
  const valueStyle = instance.style("headerValue");
  const { tokens } = useTheme();
  const calendar = instance.props;
  if (calendar.mode !== "range") return null;
  const range = instance.model.value as DateRange | null;
  const date = edge === "start" ? range?.start : range?.end ?? undefined;
  const label = edge === "start" ? calendar.startLabel : calendar.endLabel;
  const placeholder = (edge === "start" ? calendar.startPlaceholder : calendar.endPlaceholder) ?? "";
  const active = edge === "start" ? !range || range.end !== null : range?.end === null;
  const text = date ? headerDate(instance.model, date) : placeholder;
  return (
    <Semantics
      role="text"
      label={label}
      value={text}
      selected={active}
      layout={item.layout}
      style={{ ...item.style, borderColor: active ? tokens.colors.accent : item.style?.borderColor }}
    >
      <Text {...labelStyle.text}>{label}</Text>
      <Text {...valueStyle.text} color={date ? valueStyle.text?.color : tokens.colors.muted}>{text}</Text>
    </Semantics>
  );
});

function Navigation(props: PartProps<CalendarPart> & { children?: ReactNode }) {
  const { instance } = parts.usePart(props, "navigation");
  const { layout, style } = useCalendarPart(props, "navigation");
  const { previousLabel, nextLabel } = instance.props;
  const previous = useStableCallback(() => { instance.model.api.previousPage("user"); });
  const next = useStableCallback(() => { instance.model.api.nextPage("user"); });
  if (!previousLabel || !nextLabel) return null;
  return (
    <View layout={layout} style={style}>
      {props.children ?? (
        <>
          <Title />
          <AgentScope id="calendar-navigation" discoverable={false}>
            <IconButton.Root label={previousLabel} icon="chevron.left" variant="ghost" onPress={previous} disabled={instance.model.state.disabled} />
            <IconButton.Root label={nextLabel} icon="chevron.right" variant="ghost" onPress={next} disabled={instance.model.state.disabled} />
          </AgentScope>
        </>
      )}
    </View>
  );
}

function Title({ children, ...props }: PartProps<CalendarPart> & { children?: string }) {
  const { instance } = parts.usePart(props, "title");
  const { text, ...view } = useCalendarPart(props, "title");
  const { names, state } = instance.model;
  const { year, month } = dateParts(state.visibleDate);
  const label = children ?? formatMonthTitle(names, year, month);
  return (
    <Semantics role="text" heading label={label} {...view}>
      <Text {...text}>{label}</Text>
    </Semantics>
  );
}

const PresetChip = memo(function PresetChip({ id, label, selected, disabled, apply }: {
  id: string; label: string; selected: boolean; disabled: boolean; apply(id: string): void;
}) {
  const toggle = useStableCallback(() => apply(id));
  return (
    <Chip.Root label={label} size="sm" variant="secondary" color="accent" selected={selected} disabled={disabled} onToggle={toggle} />
  );
});

function Presets(props: PartProps<CalendarPart>) {
  const { instance } = parts.usePart(props, "presets");
  const { layout, style } = useCalendarPart(props, "presets");
  const { model, props: calendar } = instance;
  const apply = useStableCallback((id: string) => { void model.api.applyPreset(id, "user"); });
  if (!calendar.presets?.length) return null;
  const context = { today: model.state.today, firstWeekday: model.names.firstWeekday };
  return (
    <AgentScope id="calendar-presets" discoverable={false}>
      <View layout={layout} style={style}>
        {calendar.presets.map((preset) => {
          const range = resolvePreset(preset, context);
          return (
            <PresetChip
              key={preset.id}
              id={preset.id}
              label={preset.label}
              selected={presetMatches(model, range)}
              disabled={model.state.disabled || (model.state.mode === "multiple" && !canExpandPreset(range))}
              apply={apply}
            />
          );
        })}
      </View>
    </AgentScope>
  );
}

function presetMatches(model: CalendarModel, range: DateRange) {
  const { mode } = model.state;
  if (mode === "range") return sameRange(model.value as DateRange | null, range);
  if (mode === "single") return model.value === range.start && (range.end === null || range.end === range.start);
  return false;
}

function Flexibility(props: PartProps<CalendarPart>) {
  const { instance } = parts.usePart(props, "flexibility");
  const { layout, style } = useCalendarPart(props, "flexibility");
  const { model, props: calendar } = instance;
  const apply = useStableCallback((id: string) => { model.api.setFlexibility(id, "user"); });
  if (!calendar.flexibilityOptions?.length) return null;
  return (
    <AgentScope id="calendar-flexibility" discoverable={false}>
      <View layout={layout} style={style}>
        {calendar.flexibilityOptions.map((option) => (
          <PresetChip
            key={option.id}
            id={option.id}
            label={option.label}
            selected={model.state.flexibility === option.id}
            disabled={model.state.disabled}
            apply={apply}
          />
        ))}
      </View>
    </AgentScope>
  );
}

function Summary({ children, ...props }: PartProps<CalendarPart> & { children?: string }) {
  const { instance } = parts.usePart(props, "summary");
  const { text, ...view } = useCalendarPart(props, "summary");
  const { model, props: calendar } = instance;
  const flex = calendar.flexibilityOptions?.find((option) => option.id === model.state.flexibility);
  const label = children ?? [
    model.summary ?? (calendar.mode === "range" ? calendar.startPlaceholder : undefined) ?? "",
    model.nightsText,
    flex && flex.days > 0 ? flex.label : null,
  ].filter(Boolean).join(" · ");
  return (
    <Text {...view} {...text}>{label}</Text>
  );
}

function Footer({ children, ...props }: PartProps<CalendarPart> & { children?: ReactNode }) {
  const { layout, style } = useCalendarPart(props, "footer");
  return (
    <AgentScope id="calendar-footer" discoverable={false}>
      <View layout={layout} style={style}>{children}</View>
    </AgentScope>
  );
}

function Clear({ children, ...props }: PartProps<CalendarPart> & { children?: string }) {
  const { instance } = parts.usePart(props, "clear");
  const { model, props: calendar } = instance;
  const press = useStableCallback(() => { void model.api.clear("user"); });
  const label = children ?? calendar.clearLabel;
  if (!label) return null;
  return <Button.Root label={label} variant="ghost" onPress={press} disabled={model.state.disabled || !model.state.hasValue} />;
}

function Confirm({ children, ...props }: PartProps<CalendarPart> & { children?: string }) {
  const { instance } = parts.usePart(props, "confirm");
  const { model, props: calendar } = instance;
  const press = useStableCallback(() => { model.api.confirm("user"); });
  if (!calendar.confirmLabel) return null;
  // "Save · 3 nights": both parts come localized from the app.
  const label = children ?? [calendar.confirmLabel, model.nightsText].filter(Boolean).join(" · ");
  const incomplete = model.state.choosingEnd || !model.state.hasValue;
  return <Button.Root label={label} variant="primary" onPress={press} disabled={model.state.disabled || incomplete} />;
}

export type { CalendarActions };
export const Calendar = {
  Root,
  Header,
  HeaderItem,
  Navigation,
  Title,
  Grid,
  Presets,
  Flexibility,
  Summary,
  Footer,
  Clear,
  Confirm,
  Sheet: CalendarSheet,
};
