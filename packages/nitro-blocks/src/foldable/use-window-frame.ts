import { useContext, useLayoutEffect, useRef, useState } from "react";
import { ViewControllerContext } from "nitro-ui-renderer";
import type { LayoutRect } from "nitro-blocks-foldable";

/** Anything that reports its frame in window coordinates, like a NitroUI `View`. */
export type WindowMeasurable = { getFrameInWindow(): LayoutRect };

const same = (a: LayoutRect, b: LayoutRect) =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/**
 * A view's frame in window coordinates, measured after layout, after every root resize and when
 * `revision` changes (pass the window layout so a fold change measures again). Until the first
 * measurement it is `fallback`, usually the whole window, so the first frame already avoids the fold.
 */
export function useWindowFrame<View extends WindowMeasurable>(fallback: LayoutRect, revision?: unknown) {
  const ref = useRef<View | null>(null);
  const [frame, setFrame] = useState<LayoutRect | undefined>(undefined);
  const viewController = useContext(ViewControllerContext);
  useLayoutEffect(() => {
    let active = true;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const measure = () => {
      if (!active) return;
      const next = ref.current?.getFrameInWindow();
      if (next && next.width > 0 && next.height > 0) {
        setFrame((previous) => (previous && same(previous, next) ? previous : { ...next }));
      }
    };
    // Native layout can land a frame or more after the commit, and after a fold the window
    // resizes in steps; measure again over a short burst so a stale frame never sticks.
    const burst = () => {
      measure();
      queueMicrotask(measure);
      for (const delay of [16, 50, 120, 250, 500]) {
        const timer = setTimeout(() => {
          timers.delete(timer);
          measure();
        }, delay);
        timers.add(timer);
      }
    };
    burst();
    const subscription = viewController?.addOnSizeChangedListener(burst);
    return () => {
      active = false;
      for (const timer of timers) clearTimeout(timer);
      subscription?.remove();
    };
  }, [viewController, revision]);
  // A parent can move this view without a resize, e.g. a split pane that changes place.
  useLayoutEffect(() => {
    const check = () => {
      const next = ref.current?.getFrameInWindow();
      if (next && next.width > 0 && next.height > 0) {
        setFrame((previous) => (previous && same(previous, next) ? previous : { ...next }));
      }
    };
    queueMicrotask(check);
    const timer = setTimeout(check, 60);
    return () => clearTimeout(timer);
  });
  return { ref, frame: frame ?? fallback, measured: frame !== undefined };
}
