import { useCallback, useRef, useSyncExternalStore } from "react";
import type { FoldPosture, HeightSizeClass, WidthSizeClass, WindowLayout } from "./layout";
import { getHingeAngle, getWindowLayout, subscribeHingeAngle, subscribeWindowLayout } from "./store";
import type { HingeAngleReading } from "./WindowLayout.nitro";

function shallowEqual(a: unknown, b: unknown) {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => Object.is((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]));
}

const identity = (layout: WindowLayout) => layout;

/**
 * The app window's size classes, posture and fold. No provider: every caller shares one native
 * observer, and the first render reads the native state synchronously.
 *
 * Pass a selector to re-render only when the selected value changes (compared shallowly):
 * `useWindowLayout((layout) => layout.isSeparating)`.
 */
export function useWindowLayout(): WindowLayout;
export function useWindowLayout<Selected>(selector: (layout: WindowLayout) => Selected): Selected;
export function useWindowLayout<Selected>(selector?: (layout: WindowLayout) => Selected): Selected | WindowLayout {
  const select = (selector ?? identity) as (layout: WindowLayout) => Selected;
  const cache = useRef<{ layout: WindowLayout; select: typeof select; value: Selected } | undefined>(undefined);
  const getSnapshot = useCallback(() => {
    const layout = getWindowLayout();
    const previous = cache.current;
    if (previous && previous.layout === layout && previous.select === select) return previous.value;
    const value = select(layout);
    // A selector that builds a new object each time keeps the old one while the fields match.
    const stable = previous && shallowEqual(previous.value, value) ? previous.value : value;
    cache.current = { layout, select, value: stable };
    return stable;
  }, [select]);
  return useSyncExternalStore(subscribeWindowLayout, getSnapshot, getSnapshot);
}

const selectPosture = (layout: WindowLayout) => layout.posture;

/** `flat`, `book`, `tabletop`, `closed` or `unknown`. Re-renders only when the posture changes. */
export function usePosture(): FoldPosture {
  return useWindowLayout(selectPosture);
}

export interface WindowSizeClass {
  width: WidthSizeClass;
  height: HeightSizeClass;
  /** Wider than compact: room for two panes, as long as the height is not compact as well. */
  isWide: boolean;
}

const selectSizeClass = (layout: WindowLayout): WindowSizeClass => ({
  width: layout.widthSizeClass,
  height: layout.heightSizeClass,
  isWide: layout.widthSizeClass !== "compact",
});

/** Width and height size classes. Re-renders only when a class changes, not on every resize. */
export function useWindowSizeClass(): WindowSizeClass {
  return useWindowLayout(selectSizeClass);
}

const noSubscription = () => () => {};
const noReading = () => null;

/**
 * The hinge angle while `enabled`, for motion, haptics and other effects. Do not lay out from it:
 * use `usePosture` or `useWindowLayout`. The native stream runs only while an enabled caller is mounted.
 */
export function useHingeAngle({ enabled = true }: { enabled?: boolean } = {}): HingeAngleReading | null {
  return useSyncExternalStore(
    enabled ? subscribeHingeAngle : noSubscription,
    enabled ? getHingeAngle : noReading,
    noReading,
  );
}
