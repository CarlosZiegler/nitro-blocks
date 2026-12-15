import { definePrimitive, type ActionSource, type ActionStatus, type ChangeStatus } from "../../core";
import type { CivilDate } from "./civil";
import type { CalendarLayout, CalendarMode, CalendarValue } from "./engine";

export type CalendarState = {
  mode: CalendarMode;
  layout: CalendarLayout;
  disabled: boolean;
  /** The first day of the page on screen: a month's first day, or a week's. */
  visibleDate: CivilDate;
  today: CivilDate;
  /** `range` with a start and no end yet. */
  choosingEnd: boolean;
  /** Nights in a complete range, else `null`. */
  nights: number | null;
  /** Something is selected. */
  hasValue: boolean;
  /** The selected flexibility option id, if the calendar offers flexibility. */
  flexibility: string | null;
};

export type CalendarActions = {
  /** Applies a tap on `date` through the selection rules, as a person would. */
  select(date: CivilDate, source?: ActionSource): Promise<ChangeStatus>;
  /** Replaces the value. It must satisfy the rules. */
  setValue(value: CalendarValue, source?: ActionSource): Promise<ChangeStatus>;
  clear(source?: ActionSource): Promise<ChangeStatus>;
  /** Pages or scrolls to the page that contains `date`. */
  showDate(date: CivilDate, source?: ActionSource): ActionStatus;
  nextPage(source?: ActionSource): ActionStatus;
  previousPage(source?: ActionSource): ActionStatus;
  /** Applies a preset by id and shows its first day. */
  applyPreset(id: string, source?: ActionSource): Promise<ChangeStatus>;
  setFlexibility(id: string, source?: ActionSource): ActionStatus;
  /** Calls `onConfirm` with the current value. */
  confirm(source?: ActionSource): ActionStatus;
};

export const calendarPrimitive = definePrimitive<CalendarState, CalendarActions>()({
  parts: [
    "root",
    "header",
    "headerItem",
    "headerLabel",
    "headerValue",
    "navigation",
    "title",
    "grid",
    "presets",
    "flexibility",
    "summary",
    "footer",
    "clear",
    "confirm",
  ],
});
