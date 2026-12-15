import type { PartStyles, StyleContext } from "../../parts";
import type { PressableFeedbackState, PressFeedback } from "./primitive";

export type PressableFeedbackPart = "root" | "highlight";
/** The content decides the size, so the size is always `content`. */
export type PressableFeedbackSize = "content";
export type PressableFeedbackStyles = PartStyles<
  PressableFeedbackPart,
  PressFeedback,
  PressableFeedbackSize,
  PressableFeedbackState
>;
export type PressableFeedbackStyleContext = StyleContext<
  PressFeedback,
  PressableFeedbackSize,
  PressableFeedbackState
>;

export const pressableFeedbackStyles: PressableFeedbackStyles = {
  // The content draws itself. The root only dims while disabled.
  root: ({ tokens, state }) => ({
    style: { opacity: state.disabled ? tokens.opacity.disabled : 1 },
  }),
  // The highlight takes the root's corners and the foreground color, so it reads in both schemes.
  highlight: ({ tokens }) => ({ style: { background: tokens.colors.foreground } }),
};
