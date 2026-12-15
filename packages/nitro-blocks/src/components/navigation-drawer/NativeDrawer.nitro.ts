import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeDrawer";

/**
 * `modal` covers the content with a scrim and traps focus; `dismissible` sits beside the content,
 * which resizes as it opens; `permanent` stays open beside the content.
 */
export type DrawerMode = "modal" | "dismissible" | "permanent";
/** The edge the panel opens from. `start` is the left edge, or the right in right-to-left layouts. */
export type DrawerSide = "start" | "end";

/** Durations in seconds. `reduced` replaces the slide of a programmatic change with a fade. */
export interface DrawerMotion {
  enterDuration: number;
  enterDampingRatio: number;
  exitDuration: number;
  reduced: boolean;
}

/**
 * A screen with a side panel. The content is every child except the `NativeDrawerPanel`, which
 * the host slides in from its edge. The host owns the gestures (an edge swipe opens, a drag on the
 * panel or the scrim closes with the release velocity), the scrim (a separate layer that only
 * fades), the spring, the panel's place in right-to-left layouts, modal accessibility, Escape and
 * Android back. It reports requests; React owns `open`.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativeDrawer" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeDrawer" } })
export declare class NativeDrawer extends View {
  public constructor();
  open: boolean;
  mode: DrawerMode;
  side: DrawerSide;
  swipeToOpen: boolean;
  /** Width of the area along the edge where a swipe opens the panel, in points. */
  edgeWidth: number;
  swipeToClose: boolean;
  /** The scrim color with its alpha at full opacity; undefined draws no scrim. */
  scrimColor: number | undefined;
  dismissOnScrimPress: boolean;
  /** Spoken when the modal panel opens (iOS) and its pane title (Android). */
  label: string;
  motion: DrawerMotion;
  /** Bumped by React to make the host return to `open` after a refused request. */
  revision: number;
  /** A gesture or key asks to open or close: `swipe`, `overlay` or `escape`. */
  onOpenRequest: ((open: boolean, reason: string) => void) | undefined;
  /** The panel's resolved edge: true when it opens from the right. */
  onEdge: ((right: boolean) => void) | undefined;
  /** Diagnostics for tests: progress, edge and mode as JSON. */
  snapshot(): string;
}
