import type { ReactNode } from "react";
import type { ActionDetails, Controller } from "../../core";
import type { PartStyles } from "../../parts";
import type { CivilDate, Weekday } from "./civil";
import type {
  CalendarLayout,
  CalendarPreset,
  DateRange,
  DayContent,
  DayRules,
  FlexibilityOption,
} from "./engine";
import type { CalendarActions, CalendarState, calendarPrimitive } from "./primitive";

export type CalendarPart = (typeof calendarPrimitive.parts)[number];
export type CalendarSize = "compact" | "regular";
export type CalendarStyles = PartStyles<CalendarPart, CalendarLayout, CalendarSize, CalendarState>;

type ValueProps<Value> = {
  value?: Value;
  defaultValue?: Value;
  onValueChange?: (value: Value, details: ActionDetails) => void;
  /** Footer confirmation, e.g. "Save" or "Next". */
  onConfirm?: (value: Value, details: ActionDetails) => void;
};

export type CalendarSingleProps = ValueProps<CivilDate | null> & { mode?: "single" };
export type CalendarMultipleProps = ValueProps<readonly CivilDate[]> & {
  mode: "multiple";
  /** The most days that can be selected. */
  maxSelections?: number;
};
export type CalendarRangeProps = ValueProps<DateRange | null> & {
  mode: "range";
  /** Spoken and shown for the first day, e.g. "Check-in" or "Start date". */
  startLabel: string;
  /** Spoken and shown for the last day, e.g. "Check-out" or "End date". */
  endLabel: string;
  /** Header text while no start or end is chosen, e.g. "Add date". */
  startPlaceholder?: string;
  endPlaceholder?: string;
  /** Fewest nights between start and end. 0 allows a single-day range. Default 1. */
  minNights?: number;
  maxNights?: number;
  /** "2 nights", "1 night": shown in the summary and confirm button, and spoken. */
  formatNights?: (nights: number) => string;
};

export type CalendarModeProps = CalendarSingleProps | CalendarMultipleProps | CalendarRangeProps;

export type CalendarProps = CalendarModeProps &
  DayRules & {
    /** The grid's spoken name, e.g. "Travel dates". */
    label: string;
    /** `paged` (one month, swipe to page; default), `months` (vertical scrolling list) or `week` (a strip). */
    layout?: CalendarLayout;
    size?: CalendarSize;
    disabled?: boolean;
    /** BCP 47 locale for names and week start. Defaults to the runtime locale. */
    locale?: string;
    /** Overrides the locale's first day of the week, 0 being Sunday. */
    firstWeekday?: Weekday;
    /** Defaults to the device's local day. */
    today?: CivilDate;
    /** A day of the page on screen (controlled). */
    visibleDate?: CivilDate;
    /** A day of the first page on screen. Defaults to the selection or today. */
    defaultVisibleDate?: CivilDate;
    /** The page settled on a new first day, after a swipe, a scroll or an action. */
    onVisibleDateChange?: (firstDay: CivilDate, details: ActionDetails) => void;
    /** Content under each day number: a price, a subtitle, event dots. */
    getDayContent?: (date: CivilDate) => DayContent | undefined;
    /** Keeps room for a subtitle line in every row. Defaults to `true` when `getDayContent` is set. */
    showsSubtitles?: boolean;
    /** Quick picks such as "Today" or "This weekend". Multiple mode supports up to 400 days per preset. */
    presets?: readonly CalendarPreset[];
    /** How flexible the dates are, e.g. "Exact dates", "± 1 day". */
    flexibilityOptions?: readonly FlexibilityOption[];
    flexibility?: string;
    defaultFlexibility?: string;
    onFlexibilityChange?: (id: string, details: ActionDetails) => void;
    /** Spoken after today's date. */
    todayLabel?: string;
    /** Spoken after a selected date. */
    selectedLabel?: string;
    /** Spoken for days between the endpoints of a range. */
    inRangeLabel?: string;
    /** Spoken for struck-through days. */
    unavailableLabel?: string;
    /** Names of the page buttons. `Calendar.Navigation` renders only when both are given. */
    previousLabel?: string;
    nextLabel?: string;
    /** `Calendar.Clear`; it renders only when given. */
    clearLabel?: string;
    /** `Calendar.Confirm`; it renders only when given. */
    confirmLabel?: string;
    /** Announced when a day cannot end the range because the stay is too short. */
    minNightsMessage?: string;
    styles?: CalendarStyles;
    api?: Controller<CalendarActions>;
    agentId?: string;
    children?: ReactNode;
  };
