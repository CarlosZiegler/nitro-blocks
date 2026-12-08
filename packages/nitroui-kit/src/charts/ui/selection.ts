import { useMemo, useReducer, useState } from "react";
import { useStableCallback, type ActionSource, type ChangeStatus } from "../../core";
import { clampSelection, stepSelection } from "../select";

/** Why a chart's selection changed. */
export type ChartSelectionReason =
  /** A finger moved onto a point while scrubbing. */
  | "scrub"
  /** A tap selected or cleared a bar or segment. */
  | "tap"
  /** The finger lifted and a scrub selection cleared. */
  | "release"
  /** VoiceOver or TalkBack stepped to a point. */
  | "accessibility"
  /** A controller or agent action. */
  | "action";

export type ChartSelectionDetails = { readonly source: ActionSource; readonly reason: ChartSelectionReason };

export type ChartSelectionOptions = {
  count: number;
  selectedIndex?: number | null;
  defaultSelectedIndex?: number | null;
  onSelectionChange?: (index: number | null, details: ChartSelectionDetails) => void;
};

/** The phases the native host reports, mapped to a reason. */
export function selectionReason(phase: string): ChartSelectionReason {
  if (phase === "tap") return "tap";
  if (phase === "end") return "release";
  if (phase === "accessibility") return "accessibility";
  return "scrub";
}

/**
 * Selected point of a chart, controlled through `selectedIndex` or kept locally. Every change goes
 * through `change`, so a finger, VoiceOver, the controller and an agent report the same event.
 */
export function useChartSelection({ count, selectedIndex, defaultSelectedIndex, onSelectionChange }: ChartSelectionOptions) {
  const controlled = selectedIndex !== undefined;
  const [local, setLocal] = useState(() => clampSelection(defaultSelectedIndex, count));
  const selected = clampSelection(controlled ? selectedIndex : local, count);
  // The native host shows a touch's selection before JavaScript hears of it. Every user change
  // re-renders with a new `settled` count, so the host re-applies `selected` even when the owner
  // refused the change or kept the same value (the controlled-value settle of the reorder model).
  const [settled, settle] = useReducer((revision: number) => revision + 1, 0);
  const change = useStableCallback((index: number, details: ChartSelectionDetails): ChangeStatus => {
    if (details.source === "user") settle();
    const next = clampSelection(index, count);
    if (index >= 0 && next < 0) return "unavailable";
    if (next === selected) return "accepted";
    if (!controlled) setLocal(next);
    onSelectionChange?.(next < 0 ? null : next, details);
    return controlled ? "requested" : "accepted";
  });
  const step = useStableCallback((delta: number, details: ChartSelectionDetails) =>
    change(stepSelection(selected, delta, count), details),
  );
  return useMemo(() => ({ selected, settled, change, step }), [selected, settled, change, step]);
}

export function isIndexArgs(input: unknown): input is { index: number } {
  return (
    typeof input === "object" &&
    input !== null &&
    Number.isInteger((input as { index?: unknown }).index)
  );
}
