import { useCallback, useLayoutEffect, useRef } from "react";
import { AnimationCurve, type Animator, type ViewSpec } from "nitro-ui-renderer";
import { useTheme } from "../../theme";
import {
  pressFrames,
  releaseFeedbackFrame,
  type FeedbackFrame,
  type PressFeedback,
} from "./primitive";

function apply(view: ViewSpec, { property, value }: FeedbackFrame) {
  if (property === "scale") view.setScale(value, value, 1);
  else view.opacity = value;
}

type AnimatorKey = "scale" | "hostOpacity" | "highlightOpacity";
type Animators = Partial<Record<AnimatorKey, Animator>>;

function stop(animators: Animators, key: AnimatorKey) {
  const animator = animators[key];
  delete animators[key];
  animator?.stopAnimation(true);
}

function keyOf(frame: FeedbackFrame): AnimatorKey {
  if (frame.property === "scale") return "scale";
  return frame.target === "host" ? "hostOpacity" : "highlightOpacity";
}

/** Runs one frame as a single native animation. JavaScript never touches the frames in between. */
function run(animators: Animators, view: ViewSpec, frame: FeedbackFrame) {
  const key = keyOf(frame);
  stop(animators, key);
  const { motion } = frame;
  if (motion.kind === "instant" || motion.duration === 0) {
    apply(view, frame);
    return;
  }
  const change = () => apply(view, frame);
  const animator =
    motion.kind === "spring"
      ? view.animateSpring(motion.duration, motion.dampingRatio, change)
      : view.animate(motion.duration, AnimationCurve.EaseOut, change);
  animators[key] = animator;
  animator.startAnimation();
}

export type PressFeedbackBinding = {
  /** Attach to the pressable host: it scales or dims. */
  hostRef: (view: ViewSpec | null) => void;
  /** Attach to the highlight layer when the look is `highlight` or the press is tinted. */
  highlightRef: (view: ViewSpec | null) => void;
  /** Pass to the host's `onPressedChange`. The identity never changes. */
  onPressedChange: (pressed: boolean) => void;
};

/**
 * Press feedback for a `PressableHost`. Each press-in and press-out starts native animations with
 * the theme's motion tokens; reduced motion dims instead. `tinted` also fades in the highlight
 * layer during a `scale` press. The native host keeps even the shortest tap pressed long enough
 * for its press-in to be drawn.
 */
export function usePressFeedback(
  feedback: PressFeedback,
  restingOpacity = 1,
  tinted = false,
): PressFeedbackBinding {
  const { tokens, reducedMotion } = useTheme();
  const views = useRef<{ host: ViewSpec | null; highlight: ViewSpec | null }>({
    host: null,
    highlight: null,
  });
  const latest = useRef({ feedback, tokens, reducedMotion, restingOpacity, tinted });
  const pressOut = useRef<readonly FeedbackFrame[] | undefined>(undefined);
  const animators = useRef<Animators>({});
  useLayoutEffect(() => {
    latest.current = { feedback, tokens, reducedMotion, restingOpacity, tinted };
  });
  useLayoutEffect(() => {
    // Disabling the host can release its press synchronously during React's host update.
    stop(animators.current, "hostOpacity");
    const view = views.current.host;
    if (view) view.opacity = restingOpacity;
  }, [restingOpacity]);

  const onPressedChange = useCallback((pressed: boolean) => {
    const target = (frame: FeedbackFrame) =>
      frame.target === "host" ? views.current.host : views.current.highlight;
    if (!pressed) {
      const frames = pressOut.current;
      pressOut.current = undefined;
      for (const frame of frames ?? []) {
        const view = target(frame);
        if (view) run(animators.current, view, releaseFeedbackFrame(frame, latest.current.restingOpacity));
      }
      return;
    }
    const current = latest.current;
    const frames = pressFrames(
      current.feedback,
      current.reducedMotion,
      current.tokens,
      current.restingOpacity,
      current.tinted,
    );
    if (!frames) return;
    const started = frames.pressIn.filter((frame) => {
      const view = target(frame);
      if (view) run(animators.current, view, frame);
      return view !== null;
    });
    // Press-out returns exactly what press-in moved, even if the look changes meanwhile.
    if (started.length > 0) {
      pressOut.current = frames.pressOut.filter((out) =>
        started.some((frame) => frame.target === out.target && frame.property === out.property));
    }
  }, []);

  const hostRef = useCallback((view: ViewSpec | null) => {
    views.current.host = view;
    if (!view) {
      pressOut.current = undefined;
      stop(animators.current, "scale");
      stop(animators.current, "hostOpacity");
    }
  }, []);
  const highlightRef = useCallback((view: ViewSpec | null) => {
    views.current.highlight = view;
    if (!view) stop(animators.current, "highlightOpacity");
  }, []);
  return { hostRef, highlightRef, onPressedChange };
}
