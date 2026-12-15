import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeFloatingPanel";

/** The side of the anchor the panel prefers. `start` and `end` follow the layout direction. */
export type FloatingSide = "top" | "bottom" | "start" | "end";

/** The shared spring of the panel's entrance and exit. Durations in seconds. */
export interface FloatingMotion {
  enterDuration: number;
  enterDampingRatio: number;
  exitDuration: number;
  /** Scale the panel grows from, around the point that faces the anchor. 1 turns it off. */
  scale: number;
  /** Distance in points the panel travels away from the anchor as it enters. */
  travel: number;
  /** A plain fade: no scale and no travel. */
  reduced: boolean;
}

/** Where the panel fits, reported before it shows and whenever the room changes while it shows. */
export interface FloatingGeometry {
  /** The side it shows on after collision handling. */
  side: FloatingSide;
  /** The room on that side along the main axis, in points, after the keyboard and the margins. */
  available: number;
  anchorWidth: number;
  anchorHeight: number;
}

/**
 * Content anchored to another view, drawn above the window in its own layer: a suggestion list
 * under a field or a tooltip beside its trigger. The host draws the bubble (fill, border, shadow,
 * an optional arrow), places it on the preferred side, flips it when the other side has more
 * room, keeps it inside the screen and above the keyboard, and follows the anchor while it moves.
 * The panel enters from the anchor on one spring and leaves on a shorter one; an exit interrupted
 * by a new open reverses from the current value.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativeFloatingPanel" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeFloatingPanel" } })
export declare class NativeFloatingPanel extends View {
  public constructor();
  open: boolean;
  /** True once the layout uses the last reported geometry; the panel shows only then. */
  ready: boolean;
  anchor: View | undefined;
  placement: FloatingSide;
  /** Show on the opposite side when the preferred side is too small and the other is larger. */
  flip: boolean;
  /** Gap between the anchor and the panel, in points. */
  offset: number;
  /** Minimum distance from the safe area's edges, in points. */
  margin: number;
  avoidKeyboard: boolean;
  /** Arrow length in points; zero draws none. */
  arrowSize: number;
  fillColor: number | undefined;
  strokeColor: number | undefined;
  bubbleRadius: number;
  shadow: boolean;
  /** False lets touches pass through the panel, e.g. for a plain tooltip. */
  interactive: boolean;
  dismissOnOutsidePress: boolean;
  /** Hide the panel from VoiceOver and TalkBack when its text is already the anchor's hint. */
  accessibilityHidden: boolean;
  /** Announced name of the panel when assistive technology reaches it. */
  label: string | undefined;
  motion: FloatingMotion;
  onGeometry: ((geometry: FloatingGeometry) => void) | undefined;
  /** `outside` (a press outside the panel and its anchor) or `escape`. */
  onDismiss: ((reason: string) => void) | undefined;
  /** The panel finished entering (true) or leaving (false). */
  onSettled: ((visible: boolean) => void) | undefined;
  /** Diagnostics for tests: visibility, side and frame as JSON. */
  snapshot(): string;
}
