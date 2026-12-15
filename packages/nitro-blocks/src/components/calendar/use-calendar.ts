import { useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { actionDetails, type ActionSource, type ActionStatus, type ChangeStatus, type ValueOptions } from "../../core";
import { createSnapshotStore, createValueStore, useValueSnapshot } from "../../core/value-store";
import { useSettleChange } from "../../core/use-settle-change";
import { selectionChanged } from "../../native/actions/haptics";
import { announce } from "../../native/semantics";
import { localCivilDate } from "../date-picker/primitive";
import { addDays, isCivilDate, lastOfMonth, monthOf, type CivilDate } from "./civil";
import {
  buildDayMarks,
  compileRules,
  endBounds,
  formatRangeSummary,
  isValueAllowed,
  nightsIn,
  normalizeDates,
  pageInBounds,
  pageStart,
  presetValue,
  resolvePreset,
  sameValue,
  selectDay,
  stepPage,
  type CalendarLayout,
  type CalendarMode,
  type CalendarValue,
  type DateRange,
  type DayMarks,
} from "./engine";
import { formatDayLabel, resolveCalendarLocale, type CalendarLocale } from "./locale";
import type { CalendarActions, CalendarState } from "./primitive";
import type { CalendarProps } from "./types";

export function emptyValue(mode: CalendarMode): CalendarValue {
  return mode === "multiple" ? [] : null;
}

/** The day a page should open on: the selection, else today, inside the bounds. */
function initialDay(mode: CalendarMode, value: CalendarValue, today: CivilDate, props: CalendarProps): CivilDate {
  let day: CivilDate = today;
  if (mode === "range" && value) day = (value as DateRange).start;
  else if (mode === "multiple" && (value as readonly CivilDate[]).length) day = (value as readonly CivilDate[])[0]!;
  else if (mode === "single" && value) day = value as CivilDate;
  if (props.minimum && day < props.minimum) return props.minimum;
  if (props.maximum && day > props.maximum) return props.maximum;
  return day;
}

/** The first and last day around a page that the native grid may draw soon. */
function windowAround(layout: CalendarLayout, first: CivilDate, firstWeekday: number) {
  const before = stepPage(layout, first, -1, firstWeekday as 0);
  const after = stepPage(layout, first, 1, firstWeekday as 0);
  return { first: before, last: layout === "week" ? addDays(after, 6) : lastOfMonth(monthOf(after)) };
}

type Anchor = { date: CivilDate; revision: number; animate: boolean };

export interface CalendarModel {
  api: CalendarActions;
  state: CalendarState;
  value: CalendarValue;
  names: CalendarLocale;
  marks: DayMarks;
  marksRevision: number;
  anchor: Anchor;
  /** While the end of a range is open: the days that can end it. */
  endWindow: { first: CivilDate; last: CivilDate | null } | null;
  summary: string | null;
  nightsText: string | null;
  onNativeSelect(date: string, origin: string): void;
  onNativeWindow(first: string, last: string): void;
  onNativePage(first: string): void;
}

export function useCalendar(props: CalendarProps): CalendarModel {
  const mode: CalendarMode = props.mode ?? "single";
  const layout: CalendarLayout = props.layout ?? "paged";
  const settle = useSettleChange();
  const current = useRef(props);
  useLayoutEffect(() => {
    current.current = props;
  });

  const names = useMemo(
    () => resolveCalendarLocale(props.locale, props.firstWeekday),
    [props.locale, props.firstWeekday],
  );
  const [deviceToday] = useState(() => localCivilDate(new Date()));
  const today = props.today ?? deviceToday;
  const rules = useMemo(
    () => compileRules({
      minimum: props.minimum,
      maximum: props.maximum,
      disabledDates: props.disabledDates,
      isDateDisabled: props.isDateDisabled,
      unavailableDates: props.unavailableDates,
      isDateUnavailable: props.isDateUnavailable,
      disabledWeekdays: props.disabledWeekdays,
      minNights: props.mode === "range" ? props.minNights : undefined,
      maxNights: props.mode === "range" ? props.maxNights : undefined,
      maxSelections: props.mode === "multiple" ? props.maxSelections : undefined,
    }),
    [
      props.minimum, props.maximum, props.disabledDates, props.isDateDisabled, props.unavailableDates,
      props.isDateUnavailable, props.disabledWeekdays, props.mode,
      props.mode === "range" ? props.minNights : undefined,
      props.mode === "range" ? props.maxNights : undefined,
      props.mode === "multiple" ? props.maxSelections : undefined,
    ],
  );
  const latestRules = useRef(rules);
  latestRules.current = rules;

  const [store] = useState(() =>
    createValueStore(() => current.current as unknown as ValueOptions<CalendarValue>, emptyValue(mode)),
  );
  const local = useValueSnapshot(store.snapshot);
  const value = (props.value === undefined ? local : props.value) as CalendarValue;

  const firstWeekday = names.firstWeekday;
  const [pageStore] = useState(() =>
    createSnapshotStore(pageStart(layout, props.visibleDate ?? props.defaultVisibleDate ?? initialDay(mode, value, today, props), firstWeekday)),
  );
  const [anchorStore] = useState(() =>
    createSnapshotStore<Anchor>({ date: pageStore.getSnapshot(), revision: 0, animate: false }),
  );
  const [windowStore] = useState(() => createSnapshotStore(windowAround(layout, pageStore.getSnapshot(), firstWeekday)));
  const [flexStore] = useState(() =>
    createSnapshotStore<string | null>(props.defaultFlexibility ?? props.flexibilityOptions?.[0]?.id ?? null),
  );
  const localPage = useValueSnapshot(pageStore);
  const anchor = useValueSnapshot(anchorStore);
  const window = useValueSnapshot(windowStore);
  const localFlex = useValueSnapshot(flexStore);
  const visibleDate = props.visibleDate === undefined ? localPage : pageStart(layout, props.visibleDate, firstWeekday);
  const flexibility = props.flexibility ?? localFlex;

  // A swipe can move the native grid before the owner has committed its next visibleDate.
  const shown = useRef(visibleDate);
  const previousVisibleDate = useRef(visibleDate);
  const [, reconcilePage] = useReducer((revision: number) => revision + 1, 0);
  useLayoutEffect(() => {
    const now = anchorStore.getSnapshot();
    const pageChanged = previousVisibleDate.current !== visibleDate;
    previousVisibleDate.current = visibleDate;
    if (shown.current === visibleDate) {
      // The owner accepted a swipe and the grid is already on that page.
      if (now.date !== visibleDate) anchorStore.set({ ...now, date: visibleDate });
      return;
    }
    shown.current = visibleDate;
    anchorStore.set({ date: visibleDate, revision: now.revision + 1, animate: pageChanged });
  });

  const api = useMemo<CalendarActions>(() => {
    const read = () => (current.current.value === undefined ? store.get() : current.current.value) as CalendarValue;
    const modeOf = () => current.current.mode ?? "single";
    const layoutOf = () => current.current.layout ?? "paged";

    async function change(next: CalendarValue, source: ActionSource): Promise<ChangeStatus> {
      if (current.current.disabled) return "disabled";
      const kind = modeOf();
      if (sameValue(kind, next, read())) return "accepted";
      const status = store.change(next, source);
      if (status !== "requested") return status;
      const settled = await settle(status, next, read);
      return settled === "refused" && sameValue(kind, read(), next) ? "accepted" : settled;
    }

    function movePage(first: CivilDate, source: ActionSource): ActionStatus {
      const bounds = current.current;
      if (!pageInBounds(layoutOf(), first, bounds)) return "refused";
      const details = actionDetails(source);
      bounds.onVisibleDateChange?.(first, details);
      if (details.defaultPrevented) return "refused";
      if (bounds.visibleDate === undefined) {
        const now = anchorStore.getSnapshot();
        shown.current = first;
        pageStore.set(first);
        anchorStore.set({ date: first, revision: now.revision + 1, animate: true });
      }
      return "accepted";
    }

    const weekStart = () => resolveCalendarLocale(current.current.locale, current.current.firstWeekday).firstWeekday;
    const visible = () => current.current.visibleDate === undefined
      ? pageStore.getSnapshot()
      : pageStart(layoutOf(), current.current.visibleDate, weekStart());

    function speakResult(next: CalendarValue) {
      const props = current.current;
      if (props.mode !== "range" || !next) return;
      const range = next as DateRange;
      if (range.end === null) return;
      const locale = resolveCalendarLocale(props.locale, props.firstWeekday);
      const nights = nightsIn(range);
      const parts = [formatRangeSummary(range, locale)];
      if (nights !== null && props.formatNights) parts.push(props.formatNights(nights));
      announce(parts.join(", "));
    }

    return {
      async select(date, source = "api") {
        if (current.current.disabled) return "disabled";
        if (!isCivilDate(date)) return "refused";
        const result = selectDay(modeOf(), read(), date, latestRules.current);
        if (result.status === "refused") {
          const message = current.current.minNightsMessage;
          if (result.reason === "min-nights" && message && source === "user") announce(message);
          return "refused";
        }
        if (result.event === "unchanged") return "accepted";
        const status = await change(result.value, source);
        if (status === "accepted" && source === "user") speakResult(result.value);
        return status;
      },
      async setValue(next, source = "api") {
        if (current.current.disabled) return "disabled";
        const kind = modeOf();
        if (!isValueAllowed(kind, next, latestRules.current)) return "refused";
        const normalized = kind === "multiple" ? normalizeDates(next as readonly CivilDate[]) : next;
        const status = await change(normalized, source);
        const first = kind === "range" ? (normalized as DateRange | null)?.start
          : kind === "single" ? (normalized as CivilDate | null) : (normalized as CivilDate[])[0];
        if (status === "accepted" && first) movePage(pageStart(layoutOf(), first, weekStart()), source);
        return status;
      },
      clear(source = "api") {
        return change(emptyValue(modeOf()), source);
      },
      showDate(date, source = "api") {
        if (!isCivilDate(date)) return "refused";
        const first = pageStart(layoutOf(), date, weekStart());
        if (first === visible()) return "accepted";
        return movePage(first, source);
      },
      nextPage(source = "api") {
        return movePage(stepPage(layoutOf(), visible(), 1, weekStart()), source);
      },
      previousPage(source = "api") {
        return movePage(stepPage(layoutOf(), visible(), -1, weekStart()), source);
      },
      async applyPreset(id, source = "api") {
        if (current.current.disabled) return "disabled";
        const preset = current.current.presets?.find((item) => item.id === id);
        if (!preset) return "refused";
        const today = current.current.today ?? deviceToday;
        const range = resolvePreset(preset, { today, firstWeekday: weekStart() });
        const kind = modeOf();
        const next = presetValue(kind, range);
        if (next === undefined || !isValueAllowed(kind, next, latestRules.current)) return "refused";
        const status = await change(next, source);
        if (status === "accepted") {
          if (source === "user") selectionChanged();
          const first = pageStart(layoutOf(), range.start, weekStart());
          if (first !== visible()) movePage(first, source);
          if (source === "user") speakResult(next);
        }
        return status;
      },
      setFlexibility(id, source = "api") {
        const props = current.current;
        if (props.disabled) return "disabled";
        if (!props.flexibilityOptions?.some((option) => option.id === id)) return "refused";
        const details = actionDetails(source);
        props.onFlexibilityChange?.(id, details);
        if (details.defaultPrevented) return "refused";
        if (props.flexibility === undefined) flexStore.set(id);
        if (source === "user") selectionChanged();
        return "accepted";
      },
      confirm(source = "api") {
        const props = current.current;
        if (props.disabled) return "disabled";
        if (!props.onConfirm) return "unavailable";
        const details = actionDetails(source);
        (props.onConfirm as (value: CalendarValue, details: ReturnType<typeof actionDetails>) => void)(read(), details);
        return details.defaultPrevented ? "refused" : "accepted";
      },
    };
  }, [store, settle, pageStore, anchorStore, flexStore, deviceToday]);
  useLayoutEffect(() => props.api?.attach(api), [props.api, api]);

  // Marks for the days the grid may draw soon. The revision moves only when their content changed.
  const marks = buildDayMarks(window.first, window.last, rules, props.getDayContent);
  const marksKey = [
    marks.dates.join(","), marks.flags.join(","), marks.subtitles.join("\u0001"), marks.subtitleTones.join(","),
    marks.dotCounts.join(","), marks.dotTones.join(","), marks.accessibility.join("\u0001"),
  ].join("|");
  const revision = useRef({ key: "", value: 0 });
  if (revision.current.key !== marksKey) revision.current = { key: marksKey, value: revision.current.value + 1 };

  const range = mode === "range" ? (value as DateRange | null) : null;
  const nights = nightsIn(range);
  const choosingStart = range?.end === null ? range.start : null;
  const endWindow = useMemo(
    () => choosingStart === null ? null : endBounds(choosingStart, rules, window.last),
    [choosingStart, rules, window.last],
  );
  const rangeProps = props.mode === "range" ? props : undefined;
  const summary = range
    ? formatRangeSummary(range, names)
    : mode === "single" && value
      ? formatDayLabel(names, value as CivilDate, new Date(`${value as string}T12:00:00Z`).getUTCDay())
      : null;
  const nightsText = nights !== null && rangeProps?.formatNights ? rangeProps.formatNights(nights) : null;

  const hasValue = mode === "multiple" ? (value as readonly CivilDate[]).length > 0 : value !== null;
  const state: CalendarState = {
    mode,
    layout,
    disabled: !!props.disabled,
    visibleDate,
    today,
    choosingEnd: !!range && range.end === null,
    nights,
    hasValue,
    flexibility,
  };

  const onNativeSelect = (date: string, origin: string) => {
    if (!isCivilDate(date)) return;
    void api.select(date, "user").then((status) => {
      if (status === "accepted" && origin === "touch") selectionChanged();
    });
  };
  const onNativeWindow = (first: string, last: string) => {
    if (!isCivilDate(first) || !isCivilDate(last)) return;
    const now = windowStore.getSnapshot();
    if (now.first !== first || now.last !== last) windowStore.set({ first, last });
  };
  const onNativePage = (first: string) => {
    if (!isCivilDate(first) || first === shown.current) return;
    shown.current = first;
    const { visibleDate, onVisibleDateChange } = current.current;
    const details = actionDetails("user");
    onVisibleDateChange?.(first, details);
    if (visibleDate !== undefined || details.defaultPrevented) {
      reconcilePage();
      return;
    }
    pageStore.set(first);
    // The grid is already there: keep the anchor without a new revision.
    const now = anchorStore.getSnapshot();
    anchorStore.set({ ...now, date: first });
  };

  return {
    api,
    state,
    value,
    names,
    marks,
    marksRevision: revision.current.value,
    anchor,
    endWindow,
    summary,
    nightsText,
    onNativeSelect,
    onNativeWindow,
    onNativePage,
  };
}
