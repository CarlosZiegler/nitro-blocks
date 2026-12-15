import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeSwipeActions";

/** Which side's action tray is open. Mirrors automatically in RTL. */
export type SwipeEdge = "none" | "leading" | "trailing";

/** Native descriptor for a single swipe action tile. */
export interface NativeSwipeAction {
  id: string;
  label: string;
  /** Optional SF Symbol name (iOS) or built-in glyph name (Android). */
  icon: string | undefined;
  /** Processed RGBA color for the action tile fill. */
  backgroundColor: number;
  /** Processed RGBA color for the icon and label. */
  foregroundColor: number;
  /** Destructive actions collapse the row height smoothly when triggered. */
  destructive: boolean;
  /** Whether triggering this action smoothly collapses the row height. */
  collapseOnTrigger: boolean;
  /** Whether triggering a non-collapsing action closes the tray. */
  closeOnTrigger: boolean;
}

/**
 * Native horizontal swipe container that wraps arbitrary row content.
 * Runs pan recognition, rubber-band resistance, full-swipe expansion with threshold haptic,
 * single-open-row group coordination, scroll-to-close, RTL mirroring, destructive collapse that
 * changes row height, and accessibility custom actions on the focused content element.
 * Gesture work stays on the UI thread with no JS work per frame.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativeSwipeActions" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeSwipeActions" } })
export declare class NativeSwipeActions extends View {
  public constructor();
  /** Accessible name of the swipeable row container. */
  label: string;
  /** Localized accessible name of the overflow button. */
  overflowLabel: string;
  /** Group identifier ensuring only one row per group stays open at a time. */
  groupId: string;
  /** Leading-edge actions (left in LTR, right in RTL). */
  leadingActions: NativeSwipeAction[];
  /** Trailing-edge actions (right in LTR, left in RTL). */
  trailingActions: NativeSwipeAction[];
  /** Width of each action button in points/dp. */
  actionWidth: number;
  /** Font size for action labels (already Dynamic Type scaled on iOS). */
  labelFontSize: number;
  /** Enable full-swipe on the leading edge to trigger leadingActions[0]. */
  fullSwipeLeading: boolean;
  /** Enable full-swipe on the trailing edge to trigger trailingActions[0]. */
  fullSwipeTrailing: boolean;
  /** Fraction of the row width (0..1) where full-swipe arms with a haptic. */
  fullSwipeThreshold: number;
  /** Close automatically when an enclosing scroll view scrolls. */
  closeOnScroll: boolean;
  /** Disables swipe gestures, action taps and custom accessibility actions. */
  disabled: boolean;
  /** Honors system and theme Reduce Motion by eliminating springs and travel. */
  reducedMotion: boolean;
  /** Spring duration (seconds) for snapping open/closed. */
  springDuration: number;
  /** Spring damping ratio for snapping open/closed. */
  springDampingRatio: number;
  /** Collapse animation duration (seconds) for destructive actions. */
  collapseDuration: number;

  /** Fires when the open edge settles ("none" | "leading" | "trailing") from a user gesture or scroll/group close. */
  onOpenChange: ((edge: SwipeEdge, fromUser: boolean) => void) | undefined;
  /** Fires when an action is invoked via tap, full-swipe, or accessibility custom action. */
  onAction: ((actionId: string, trigger: string, edge: SwipeEdge) => void) | undefined;
  /** Fires after a collapsing action finishes its native exit animation. */
  onCollapseComplete: ((actionId: string) => void) | undefined;

  /** Programmatically open or close an edge. */
  setOpenEdge(edge: SwipeEdge, animated: boolean): void;
  /** Programmatically run the smooth destructive collapse for an action. */
  collapse(actionId: string): void;
  /** Restore a collapsed row back to its natural height. */
  resetCollapse(): void;
}
