import {
  activate,
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
} from "../../core";
import type { ResolvedThemeTokens } from "../../theme/tokens";
import type { SharedViewProps } from "nitro-ui-renderer";

/** How a pressed control answers the finger. Reduced motion turns every look into a dim. */
export type PressFeedback = "scale" | "highlight" | "opacity" | "none";

export function surfaceFeedback(
  feedback: PressFeedback,
  liveGlass: boolean,
  reducedMotion: boolean,
  disabled: boolean,
): { interactive: boolean; look: PressFeedback } {
  const interactive = liveGlass && !reducedMotion && !disabled;
  return { interactive, look: disabled || interactive ? "none" : feedback };
}

/** Reserve the target in Android layout so its native bounds have room around the visual surface. */
export function minimumTargetLength(length: number | `${number}%` | undefined, minimum: number) {
  return typeof length === "string" ? length : Math.max(length ?? 0, minimum);
}

export function surfaceFlexGrow(
  android: boolean,
  host: SharedViewProps["layout"],
  surface: SharedViewProps["layout"],
): 1 | undefined {
  if (surface?.height !== undefined) return undefined;
  if (!android || host?.height !== undefined || host?.minHeight !== undefined) return 1;
  // Host flex can grow along either axis. Preserve a sized control inside its reserved target.
  if (surface?.minHeight === undefined && (host?.flexGrow ?? host?.flex ?? 0) > 0) return 1;
  return undefined;
}

export type PressableFeedbackState = { disabled: boolean };
export type PressableFeedbackActions = {
  press(source?: ActionSource): ActionStatus;
  /** `unavailable` when the pressable has no long press. */
  longPress(source?: ActionSource): ActionStatus;
};
export type PressableHandler = (details: ActionDetails) => void;

export const pressableFeedbackPrimitive = definePrimitive<
  PressableFeedbackState,
  PressableFeedbackActions
>()({ parts: ["root", "highlight"] });

export function pressPressable(
  state: PressableFeedbackState,
  source: ActionSource,
  handler: PressableHandler | undefined,
): ActionStatus {
  return activate(state.disabled, source, handler);
}

/**
 * The highlight layer's default opacity while pressed. Its color is the foreground, so it works in
 * both schemes.
 * @deprecated Read `tokens.motion.highlightOpacity`, which themes can tune.
 */
export const HIGHLIGHT_OPACITY = 0.12;

export type FeedbackMotion =
  | { kind: "instant" }
  | { kind: "timing"; duration: number }
  | { kind: "spring"; duration: number; dampingRatio: number };

/** One native animation: a property of the host or the highlight layer, its end value and motion. */
export type FeedbackFrame = {
  target: "host" | "highlight";
  property: "scale" | "opacity";
  value: number;
  motion: FeedbackMotion;
};

type FeedbackTokens = Pick<ResolvedThemeTokens, "motion">;

/** Reset the property moved on press-in, using the latest host opacity after a prop change. */
export function releaseFeedbackFrame(frame: FeedbackFrame, restingOpacity: number): FeedbackFrame {
  return frame.target === "host" && frame.property === "opacity"
    ? { ...frame, value: restingOpacity }
    : frame;
}

/** Every native animation of one press. */
export type PressFrames = {
  pressIn: readonly FeedbackFrame[];
  pressOut: readonly FeedbackFrame[];
};

/**
 * The press of a look as a set of native animations. `tinted` adds the highlight layer to the
 * `scale` look, so a solid fill also changes colour under the finger. Reduced motion keeps only
 * the dim of the host.
 */
export function pressFrames(
  feedback: PressFeedback,
  reducedMotion: boolean,
  tokens: FeedbackTokens,
  restingOpacity = 1,
  tinted = false,
): PressFrames | undefined {
  const base = feedbackFrames(feedback, reducedMotion, tokens, restingOpacity);
  if (!base) return undefined;
  const { motion } = tokens;
  if (!tinted || feedback !== "scale" || reducedMotion) {
    return { pressIn: [base.pressIn], pressOut: [base.pressOut] };
  }
  const tint = { target: "highlight", property: "opacity" } as const;
  return {
    pressIn: [
      base.pressIn,
      { ...tint, value: motion.highlightOpacity, motion: { kind: "timing", duration: motion.duration.pressIn } },
    ],
    pressOut: [
      base.pressOut,
      { ...tint, value: 0, motion: { kind: "timing", duration: motion.duration.stateChange } },
    ],
  };
}

/**
 * The press-in and press-out animations for a look. Press-out always returns the property that
 * press-in moved, so the control rests even when the look changes during a press.
 */
export function feedbackFrames(
  feedback: PressFeedback,
  reducedMotion: boolean,
  { motion }: FeedbackTokens,
  restingOpacity = 1,
): { pressIn: FeedbackFrame; pressOut: FeedbackFrame } | undefined {
  if (feedback === "none") return undefined;
  const instant: FeedbackMotion = { kind: "instant" };
  if (reducedMotion) {
    const dim = { target: "host", property: "opacity", motion: instant } as const;
    return {
      pressIn: { ...dim, value: restingOpacity * motion.pressedOpacity },
      pressOut: { ...dim, value: restingOpacity },
    };
  }
  const stateChange: FeedbackMotion = { kind: "timing", duration: motion.duration.stateChange };
  if (feedback === "scale") {
    const spring = motion.spring.snappy;
    const pressIn: FeedbackMotion = { kind: "timing", duration: motion.duration.pressIn };
    return {
      pressIn: { target: "host", property: "scale", value: motion.pressedScale, motion: pressIn },
      pressOut: {
        target: "host",
        property: "scale",
        value: 1,
        motion: { kind: "spring", duration: spring.duration, dampingRatio: spring.dampingRatio },
      },
    };
  }
  if (feedback === "opacity") {
    return {
      pressIn: {
        target: "host",
        property: "opacity",
        value: restingOpacity * motion.pressedOpacity,
        motion: instant,
      },
      pressOut: { target: "host", property: "opacity", value: restingOpacity, motion: stateChange },
    };
  }
  return {
    pressIn: { target: "highlight", property: "opacity", value: motion.highlightOpacity, motion: instant },
    pressOut: { target: "highlight", property: "opacity", value: 0, motion: stateChange },
  };
}
