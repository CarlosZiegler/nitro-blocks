import { definePrimitive, type ActionSource, type ActionStatus } from "../../core";
import type { CivilDate } from "../calendar/civil";

/** A complete range: both days chosen, `end` on or after `start`. */
export type CompleteDateRange = { readonly start: CivilDate; readonly end: CivilDate };

export type DateRangePickerPresentation = "sheet" | "inline";

export type DateRangePickerState = {
  open: boolean;
  disabled: boolean;
  presentation: DateRangePickerPresentation;
  value: CompleteDateRange | null;
  /** The range being edited: the start alone while the end is open. */
  draft: { start: CivilDate; end: CivilDate | null } | null;
};

export type DateRangePickerActions = {
  /** Presents the sheet with the committed range as the draft. Inline pickers are always open. */
  open(source?: ActionSource): ActionStatus;
  /** Replaces the draft. Inline pickers commit a complete range at once. */
  setRange(range: CompleteDateRange | null, source?: ActionSource): Promise<ActionStatus>;
  /** Commits the draft and closes the sheet. */
  confirm(source?: ActionSource): Promise<ActionStatus>;
  /** Discards the draft and closes the sheet. */
  cancel(source?: ActionSource): ActionStatus;
};

export const dateRangePickerPrimitive = definePrimitive<DateRangePickerState, DateRangePickerActions>()({
  parts: ["root", "label", "trigger", "value", "sheetTitle"],
});

export function isCompleteRange(input: unknown): input is CompleteDateRange {
  return typeof input === "object" && input !== null
    && typeof (input as CompleteDateRange).start === "string"
    && typeof (input as CompleteDateRange).end === "string";
}
