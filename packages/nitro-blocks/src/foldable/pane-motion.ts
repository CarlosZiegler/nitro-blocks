import { useLayoutEffect, useRef } from "react";
import { AnimationCurve } from "nitro-ui-renderer";
import type { LayoutRect } from "nitro-blocks-foldable";
import { useTheme } from "../theme";

/** The part of a native view a pane animates. A NitroUI `View` or `Semantics` host satisfies it. */
export type AnimatablePane = {
  opacity: number;
  setTranslation(x: number, y: number, z: number): void;
  animate(duration: number, curve: AnimationCurve, animations: () => void): PaneAnimator;
  animateSpring(duration: number, dampingRatio: number, animations: () => void): PaneAnimator;
};

type PaneAnimator = { startAnimation(): void; stopAnimation(withoutFinishing?: boolean): void };

/**
 * Moves a pane smoothly when the fold changes its place: the pane jumps to the new layout, starts
 * from where it was and springs home with the `smooth` motion token. Reduce Motion swaps the move
 * for a short fade. A window resize (rotation, multitasking) is left to the system.
 */
export function usePaneMotion(
  view: { current: AnimatablePane | null },
  rect: LayoutRect | undefined,
  windowKey: string,
) {
  const { tokens, reducedMotion } = useTheme();
  const previous = useRef<{ rect: LayoutRect | undefined; windowKey: string } | undefined>(undefined);
  const running = useRef<PaneAnimator | undefined>(undefined);
  useLayoutEffect(
    () => () => {
      running.current?.stopAnimation(true);
      running.current = undefined;
    },
    [],
  );
  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = { rect, windowKey };
    const pane = view.current;
    if (!last || !pane || last.windowKey !== windowKey) return;
    // A new change takes over from a move still in flight, which stops where it is.
    running.current?.stopAnimation(true);
    running.current = undefined;
    const start = (animator: PaneAnimator) => {
      running.current = animator;
      animator.startAnimation();
    };
    const fade = () => {
      pane.opacity = 0.4;
      start(
        pane.animate(tokens.motion.duration.fast, AnimationCurve.EaseOut, () => {
          pane.opacity = 1;
        }),
      );
    };
    // Flow layout has no rect to start from: fade between the arrangements instead of moving.
    if (!last.rect || !rect) {
      if (last.rect !== rect) fade();
      return;
    }
    const dx = last.rect.x - rect.x;
    const dy = last.rect.y - rect.y;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && last.rect.width === rect.width && last.rect.height === rect.height) return;
    if (reducedMotion) {
      fade();
      return;
    }
    const { duration, dampingRatio } = tokens.motion.spring.smooth;
    pane.setTranslation(dx, dy, 0);
    start(pane.animateSpring(duration, dampingRatio, () => pane.setTranslation(0, 0, 0)));
  }, [view, rect, windowKey, reducedMotion, tokens]);
}
