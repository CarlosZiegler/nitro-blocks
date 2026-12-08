import { definePrimitive, type ActionSource, type ChangeStatus } from "../../core";
import { createSnapshotStore } from "../../core/value-store";
import { carouselDetails, realIndex, type CarouselChangeDetails, type CarouselChangeReason } from "./primitive";

/** `stretch`: the active dot grows into a pill that slides between pages. `dots`: equal dots, only the color moves. */
export type PageIndicatorVariant = "dots" | "stretch";
export type PageIndicatorSize = "sm" | "md";

export type PageIndicatorState = { index: number; count: number; disabled: boolean };
export type PageIndicatorActions = {
  select(index: number, source?: ActionSource): ChangeStatus;
  next(source?: ActionSource): ChangeStatus;
  previous(source?: ActionSource): ChangeStatus;
};

export const pageIndicatorPrimitive = definePrimitive<PageIndicatorState, PageIndicatorActions>()({
  parts: ["root", "dot", "activeDot"],
});

/** An index value owned by its props or kept locally, with the change reason in the details. */
export type IndexValueOptions = {
  value?: number;
  defaultValue?: number;
  disabled?: boolean;
  onValueChange?: (index: number, details: CarouselChangeDetails) => void;
};

/**
 * The selected index of a carousel or page indicator. Like the kit's value store, but each change
 * carries why it happened (`reason`) next to who asked (`source`).
 */
export function createIndexValue(options: () => IndexValueOptions & { count: number }) {
  const initial = options().defaultValue ?? 0;
  const snapshot = createSnapshotStore(initial);
  const clamp = (index: number) => {
    const { count } = options();
    return count <= 0 ? 0 : Math.min(Math.max(index, 0), count - 1);
  };
  const get = () => {
    const { value } = options();
    return clamp(value === undefined ? snapshot.getSnapshot() : value);
  };
  return {
    snapshot,
    get,
    change(next: number, source: ActionSource, reason: CarouselChangeReason): ChangeStatus {
      const current = options();
      if (current.disabled) return "disabled";
      if (!Number.isInteger(next) || next < 0 || next >= current.count) return "unavailable";
      if (next === get()) return "accepted";
      const details = carouselDetails(source, reason);
      current.onValueChange?.(next, details);
      if (details.defaultPrevented) return "refused";
      if (current.value !== undefined) return next === get() ? "accepted" : "requested";
      snapshot.set(next);
      return "accepted";
    },
    /** Keep an uncontrolled index inside the items after the data shrinks, without an event. */
    reconcile() {
      const current = options();
      if (current.value !== undefined) return;
      const local = snapshot.getSnapshot();
      if (current.count > 0 && local >= current.count) snapshot.set(current.count - 1);
    },
  };
}

/** The neighbour page for next/previous; wraps when the strip loops. */
export function neighborPage(index: number, delta: 1 | -1, count: number, loops: boolean): number | undefined {
  if (count <= 0) return undefined;
  const next = index + delta;
  if (next >= 0 && next < count) return next;
  return loops && count > 1 ? realIndex(next, count) : undefined;
}

/**
 * Which dots a window of `maxVisible` draws for a selection, and how large each one is. The
 * window keeps the selection away from its edges while it can, and shrinks the outer dots when
 * more pages lie beyond them. The native indicator applies the same rule every frame.
 */
export function dotWindow(index: number, count: number, maxVisible: number): { first: number; scales: number[] } {
  const visible = Math.max(1, Math.min(count, Math.max(1, Math.floor(maxVisible))));
  if (count <= visible) return { first: 0, scales: Array.from({ length: count }, () => 1) };
  const half = Math.floor(visible / 2);
  const first = Math.min(Math.max(index - half, 0), count - visible);
  const scales = Array.from({ length: visible }, (_, slot) => {
    const page = first + slot;
    const moreBefore = first > 0;
    const moreAfter = first + visible < count;
    if ((slot === 0 && moreBefore) || (slot === visible - 1 && moreAfter)) return 0.5;
    if ((slot === 1 && moreBefore) || (slot === visible - 2 && moreAfter)) return page === index ? 1 : 0.75;
    return 1;
  });
  return { first, scales };
}
