import { activate, definePrimitive, type ActionDetails, type ActionSource, type ActionStatus } from "../../core";

export type BottomActionBarState = {
  disabled: boolean;
  busy: boolean;
  occluded: boolean;
};

export type BottomActionBarActions = {
  press(source?: ActionSource): ActionStatus;
};

export const bottomActionBarPrimitive = definePrimitive<BottomActionBarState, BottomActionBarActions>()({
  parts: ["root", "notice", "summary", "price", "subtitle", "link", "action"],
});

/**
 * Where the dock sits. A keyboard lift uses margin only: `useKeyboardInset` already excludes the
 * bottom safe area, so padding stays 0 while the keyboard is up and returns with the safe area
 * after it dismisses. `lift` false keeps the bar on the resting inset.
 */
export function dockInset(
  keyboard: number,
  safeBottom: number,
  lift: boolean,
): { marginBottom: number; paddingBottom: number } {
  if (!lift) return { marginBottom: 0, paddingBottom: safeBottom };
  if (keyboard > 0) return { marginBottom: keyboard, paddingBottom: 0 };
  return { marginBottom: 0, paddingBottom: safeBottom };
}

/** Content scrolls under the dock when its bottom passes the dock's top by more than one point. */
export function contentOccludes(contentBottom: number, barTop: number): boolean {
  return contentBottom > barTop + 1;
}

export function pressDock(
  disabled: boolean,
  busy: boolean,
  source: ActionSource,
  handler: (details: ActionDetails) => void,
): ActionStatus {
  return activate(disabled || busy, source, handler);
}

/** The spoken and visible button label while `rollingValue` is set. Two fraction digits at most. */
export function formatRollingValue(value: number): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);
}

export type RollingColumn = {
  from: string;
  to: string;
  /** True only when both glyphs are digits and they differ. Everything else snaps. */
  rolls: boolean;
};

function isDigit(char: string): boolean {
  return char >= "0" && char <= "9";
}

/**
 * Columns aligned from the end, so a price change rolls the digits that moved.
 * Blank padding on both sides is dropped. A length change should remount the row.
 */
export function rollingColumns(previous: string, next: string): RollingColumn[] {
  const width = Math.max(previous.length, next.length);
  const left = previous.padStart(width, " ");
  const right = next.padStart(width, " ");
  const columns: RollingColumn[] = [];
  for (let index = 0; index < width; index += 1) {
    const from = left[index] ?? " ";
    const to = right[index] ?? " ";
    if (from === " " && to === " ") continue;
    columns.push({
      from: from === " " ? "" : from,
      to: to === " " ? "" : to,
      rolls: from !== to && isDigit(from) && isDigit(to),
    });
  }
  return columns;
}
