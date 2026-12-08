import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import type { View } from "nitro-ui-renderer/hybrids";
import { NativeCalendar } from "./NativeCalendar.nitro";
import { NativeCalendarSheet } from "./NativeCalendarSheet.nitro";

type Settable<T> = {
  -readonly [K in keyof T as T[K] extends (...args: never[]) => unknown ? never : K]: T[K];
};
type HostValues<T> = { [K in keyof T]: T[K] extends readonly (infer Item)[] ? readonly Item[] : T[K] };

type CalendarFields = Omit<Settable<NativeCalendar>, keyof Settable<View>>;
type SheetFields = Omit<Settable<NativeCalendarSheet>, keyof Settable<View>>;

/** Props of the native calendar grid; see `NativeCalendar` for each field. Colors are processed. */
export type CalendarHostProps = Omit<SharedViewProps, "children"> & HostValues<CalendarFields>;
export type CalendarSheetHostProps = SharedViewProps & HostValues<SheetFields>;

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitCalendar: { view: NativeCalendar; props: CalendarHostProps };
    KitCalendarSheet: { view: NativeCalendarSheet; props: CalendarSheetHostProps };
  }
}

/** One setter per field: each writes the prop straight to the hybrid view. */
function setters<ViewType, Keys extends string>(keys: readonly Keys[]) {
  const result = {} as Record<Keys, (view: ViewType, value: unknown) => void>;
  for (const key of keys) {
    result[key] = (view, value) => {
      (view as Record<string, unknown>)[key] = value;
    };
  }
  return result;
}

const calendarKeys = [
  "layoutMode", "selectionMode", "firstWeekday", "today", "minimum", "maximum", "disabledWeekdays",
  "anchorDate", "anchorRevision", "animateAnchor", "selectedDates", "rangeStart", "rangeEnd",
  "rangeEndFirst", "rangeEndLast", "markDates", "markFlags", "markSubtitles", "markSubtitleColors",
  "markDotCounts", "markDotColors", "markAccessibility", "marksRevision", "weekdaySymbols",
  "weekdayNames", "monthNames", "monthTitlePattern", "dayLabelPattern", "label", "todayLabel",
  "selectedLabel", "startLabel", "endLabel", "inRangeLabel", "unavailableLabel", "showsWeekdays",
  "showsMonthTitles", "showsSubtitles", "fontSize", "accentColor", "accentForegroundColor",
  "rangeColor", "rangeForegroundColor", "foregroundColor", "mutedColor", "todayColor",
  "surfaceColor", "separatorColor", "reducedMotion", "springDuration", "springDamping",
  "onSelectDay", "onVisibleRangeChange", "onPageChange",
] as const satisfies readonly (keyof CalendarHostProps)[];

const sheetKeys = [
  "open", "label", "dark", "animatePresentation", "dismissible", "grabber", "sheetColor",
  "backdropColor", "sheetCornerRadius", "returnFocus", "onDismiss",
] as const satisfies readonly (keyof CalendarSheetHostProps)[];

type Covered<Missing extends never> = Missing;
/** Every field of the specs has a setter: a missing key fails to compile here. */
export type CalendarHostCoverage = Covered<Exclude<keyof CalendarFields, (typeof calendarKeys)[number]>>
  | Covered<Exclude<keyof SheetFields, (typeof sheetKeys)[number]>>;

export const CalendarHost = registerView("KitCalendar", () => new NativeCalendar(), {
  ...viewPropsSetters,
  ...setters<NativeCalendar, (typeof calendarKeys)[number]>(calendarKeys),
});

export const CalendarSheetHost = registerView("KitCalendarSheet", () => new NativeCalendarSheet(), {
  ...viewPropsSetters,
  ...setters<NativeCalendarSheet, (typeof sheetKeys)[number]>(sheetKeys),
});
