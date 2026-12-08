import { activate, definePrimitive, type ActionDetails, type ActionSource, type ActionStatus } from "../../core";
import { timelineCopy, type TimelineLabels, type TimelineLocale } from "./labels";

export type { TimelineLabels, TimelineLocale } from "./labels";

export type TimelineOrientation = "vertical" | "horizontal";
export type TimelineStatus = "done" | "current" | "upcoming" | "failed";

export type TimelineItem = {
  id: string;
  title: string;
  description?: string;
  /** Already formatted, for example "2:14 pm". Appended to the spoken step label. */
  time?: string;
  /** SF Symbol. Done and failed draw their own check and cross when this is omitted. */
  icon?: string;
  status: TimelineStatus;
};

export function timelineLabels(locale: TimelineLocale = "en"): TimelineLabels {
  return timelineCopy[locale];
}

/**
 * "Step 2 of 3, current, Out for delivery, Courier is close, 2:14 pm".
 * `index` is 1-based. Title and description are the visible step, so a reader hears which step
 * is current. Blank pieces are skipped. The time is the caller's formatted string.
 */
export function timelineLabel(
  labels: TimelineLabels,
  index: number,
  count: number,
  status: TimelineStatus,
  time?: string,
  title?: string,
  description?: string,
): string {
  const parts = [labels.step(index, count), labels[status]];
  const name = title?.trim();
  const detail = description?.trim();
  const clock = time?.trim();
  if (name) parts.push(name);
  if (detail) parts.push(detail);
  if (clock) parts.push(clock);
  return parts.join(", ");
}

/**
 * A step with only its own chrome is one element. Extra children would be swallowed by that
 * element, so the sentence moves to its own text element and those children stay reachable.
 */
export function timelineItemAccessibility(extraChildren: boolean): { sentenceRole: "text" | undefined } {
  return { sentenceRole: extraChildren ? "text" : undefined };
}

/** The connector leaving a step fills only once that step is done. */
export function connectorFilled(status: TimelineStatus): boolean {
  return status === "done";
}

/** The current marker pulses unless reduced motion is on. */
export function pulseActive(status: TimelineStatus, reduced: boolean): boolean {
  return status === "current" && !reduced;
}

/**
 * How the done check moves. The first paint rests, so a step that mounts done does not pop.
 * A later completion springs in from 0.92. Reduced motion always rests.
 */
export function checkMotion(input: {
  reduced: boolean;
  selected: boolean;
  seen: boolean;
}):
  | { kind: "rest"; opacity: number; scale: number }
  | { kind: "spring"; opacity: number; scale: number; fromScale: number }
  | { kind: "fade"; opacity: number; scale: number } {
  if (!input.seen || input.reduced) {
    return { kind: "rest", opacity: input.selected ? 1 : 0, scale: 1 };
  }
  if (input.selected) return { kind: "spring", opacity: 1, scale: 1, fromScale: 0.92 };
  return { kind: "fade", opacity: 0, scale: 1 };
}

/**
 * The connector's scale along its axis. Already-filled steps rest at full length on first paint.
 * A later completion grows from 0.2. Reduced motion snaps.
 */
export function connectorMotion(input: { reduced: boolean; filled: boolean; seen: boolean }):
  | { kind: "rest"; scale: number }
  | { kind: "fill"; from: number; to: number } {
  if (!input.filled) return { kind: "rest", scale: 0.2 };
  if (!input.seen || input.reduced) return { kind: "rest", scale: 1 };
  return { kind: "fill", from: 0.2, to: 1 };
}

/** What the agent reads: the current step, otherwise a failure, otherwise the completed ids. */
export function timelineValue(items: readonly Pick<TimelineItem, "id" | "status">[]): string {
  const current = items.find((item) => item.status === "current");
  if (current) return current.id;
  const failed = items.find((item) => item.status === "failed");
  if (failed) return failed.id;
  return items.filter((item) => item.status === "done").map((item) => item.id).join(",");
}

export type TimelineState = {
  orientation: TimelineOrientation;
  current: string;
};

export type TimelineActions = {
  complete(id: string, source?: ActionSource): ActionStatus;
};

export type TimelineOptions = {
  items: readonly TimelineItem[];
  onComplete?: (id: string, details: ActionDetails) => void;
};

export const timelinePrimitive = definePrimitive<TimelineState, TimelineActions>()({
  parts: ["root", "item", "indicator", "connector", "title", "description", "time", "icon"],
});

export type TimelineCompleteResult = {
  status: ActionStatus;
  /** True when this call moved a step out of a not-done status. Already-done calls stay quiet. */
  completed: boolean;
};

/**
 * Marks one step done. An unknown id, or a timeline with no `onComplete`, is unavailable.
 * A step that is already done is accepted and does not call back. The parent owns the next
 * `items` array; this function does not mutate it.
 */
export function completeStep(options: TimelineOptions, id: string, source: ActionSource): TimelineCompleteResult {
  const item = options.items.find((entry) => entry.id === id);
  if (!item || !options.onComplete) return { status: "unavailable", completed: false };
  if (item.status === "done") return { status: "accepted", completed: false };
  const status = activate(false, source, (details) => options.onComplete?.(id, details));
  return { status, completed: status === "accepted" };
}

export function createTimelineModel(options: () => TimelineOptions) {
  function complete(id: string, source: ActionSource = "api") {
    return completeStep(options(), id, source);
  }
  return {
    complete,
    actions: {
      complete: (id, source) => complete(id, source).status,
    } satisfies TimelineActions,
  };
}
