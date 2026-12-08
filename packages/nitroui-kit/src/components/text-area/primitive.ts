import { definePrimitive } from "../../core";
import type { TextActions } from "../../native/editing/text-model";

export type TextAreaState = {
  disabled: boolean;
  invalid: boolean;
  focused: boolean;
  empty: boolean;
  /** The text has reached `maxLength`. */
  full: boolean;
};
export type TextAreaActions = Omit<TextActions, "submit">;
export type TextAreaResize = "fixed" | "growing";

export const textAreaPrimitive = definePrimitive<TextAreaState, TextAreaActions>()({
  parts: ["root", "label", "editor", "hint", "error", "counter"],
});

/** A fixed area keeps `minRows`. A growing one stops at `maxRows`, where 0 means no limit. */
export function textAreaRows(variant: TextAreaResize, minRows = 3, maxRows = 8) {
  const lowest = Math.max(1, Math.round(minRows));
  if (variant === "fixed") return { minRows: lowest, maxRows: lowest };
  const highest = Math.round(maxRows);
  return { minRows: lowest, maxRows: highest <= 0 ? 0 : Math.max(lowest, highest) };
}

/** The visible count. Its spoken form comes from the localized `counterLabel`. */
export function counterText(count: number, maxLength: number | undefined) {
  return maxLength === undefined ? String(count) : `${count}/${maxLength}`;
}

/** What the editor says about its length: the localized label, else the count on screen. */
export function spokenCounter(
  count: number,
  maxLength: number | undefined,
  label: ((count: number, maxLength: number | undefined) => string) | undefined,
  shown: string | undefined,
) {
  if (label) return label(count, maxLength);
  return shown ?? (maxLength === undefined ? undefined : counterText(count, maxLength));
}

/** Reaching the limit is spoken once, on the edit that fills the area. */
export function limitAnnouncement(wasFull: boolean, full: boolean, spoken: string | undefined) {
  return full && !wasFull ? spoken : undefined;
}
