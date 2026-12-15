import type { ResolvedThemeTokens } from "../../theme/tokens";
import type { FloatingMotion } from "./NativeFloatingPanel.nitro";

/**
 * Enter on the theme's snappy spring from a slightly smaller size at the anchor, leave on a
 * shorter critically damped spring so a dismissal never lingers. Reduced motion keeps the fade.
 */
export function floatingMotion(
  tokens: Pick<ResolvedThemeTokens, "motion">,
  reducedMotion: boolean,
  emphasis: "list" | "tooltip" = "list",
): FloatingMotion {
  const { spring, duration, enterOffset } = tokens.motion;
  if (reducedMotion) {
    const fade = Math.max(duration.stateChange, 0.1);
    return { enterDuration: fade, enterDampingRatio: 1, exitDuration: fade, scale: 1, travel: 0, reduced: true };
  }
  return {
    enterDuration: spring.snappy.duration,
    enterDampingRatio: spring.snappy.dampingRatio,
    exitDuration: Math.max(duration.exit, spring.snappy.duration * 0.6),
    // A tooltip grows from its arrow; a list only settles, since it covers more of the screen.
    scale: emphasis === "tooltip" ? 0.86 : 0.96,
    travel: enterOffset / 2,
    reduced: false,
  };
}
