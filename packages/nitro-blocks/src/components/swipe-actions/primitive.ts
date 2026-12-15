import {
  actionDetails,
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
  type ChangeStatus,
} from "../../core";
import { createValueStore } from "../../core/value-store";
import type { Confirmation } from "../../agent";

export type SwipeEdge = "none" | "leading" | "trailing";
export type SwipeActionSide = Exclude<SwipeEdge, "none">;
export type SwipeActionTone = "default" | "accent" | "success" | "warning" | "danger";
export type SwipeActionTrigger = "tap" | "full-swipe" | "accessibility" | "api" | "agent";
export type SwipeActionsVariant = "filled" | "soft";
export type SwipeActionsSize = "sm" | "md" | "lg";

export interface SwipeActionDetails extends ActionDetails {
  readonly trigger: SwipeActionTrigger;
  readonly edge: SwipeActionSide;
  readonly destructive: boolean;
}

export interface SwipeAction {
  id: string;
  /** Required localized label for the button, VoiceOver/TalkBack custom action, and agent option. */
  label: string;
  /** Optional SF Symbol name on iOS / built-in glyph name on Android. */
  icon?: string;
  /** Semantic color intent. Defaults to `"danger"` when `destructive` is true, else `"default"`. */
  tone?: SwipeActionTone;
  /** Marks the action destructive: defaults `collapseOnTrigger` to true and tone to `"danger"`. */
  destructive?: boolean;
  /** Smoothly collapses the row height when triggered. Defaults to `Boolean(destructive)`. */
  collapseOnTrigger?: boolean;
  /** Closes the swipe tray after triggering a non-collapsing action. Defaults to `true`. */
  closeOnTrigger?: boolean;
  /** Optional localized confirmation shown when an agent invokes this action. */
  confirm?: Confirmation;
  /** Per-action callback invoked alongside the root `onAction` handler. */
  onPress?: (details: SwipeActionDetails) => void;
}

export interface SwipeActionsState {
  openEdge: SwipeEdge;
  collapsed: boolean;
  disabled: boolean;
  hasLeading: boolean;
  hasTrailing: boolean;
}

export interface SwipeActionsActions {
  open(edge: SwipeActionSide, source?: ActionSource): ChangeStatus;
  close(source?: ActionSource): ChangeStatus;
  trigger(actionId: string, source?: ActionSource): ActionStatus;
  collapse(actionId?: string, source?: ActionSource): ActionStatus;
  reset(source?: ActionSource): ActionStatus;
}

export interface SwipeActionsGroupActions {
  closeAll(source?: ActionSource): void;
}

export interface SwipeActionsOptions {
  leading?: readonly SwipeAction[];
  trailing?: readonly SwipeAction[];
  openEdge?: SwipeEdge;
  defaultOpenEdge?: SwipeEdge;
  disabled?: boolean;
  onOpenChange?: (edge: SwipeEdge, details: ActionDetails) => void;
  onAction?: (actionId: string, details: SwipeActionDetails) => void;
  onCollapseComplete?: (actionId: string) => void;
}

export const swipeActionsPrimitive = definePrimitive<SwipeActionsState, SwipeActionsActions>()({
  parts: ["root", "content", "action", "actionLabel", "actionIcon"],
});

export const swipeActionsGroupPrimitive = definePrimitive<
  { openCount: number },
  SwipeActionsGroupActions
>()({
  parts: ["root"],
});

export function swipeActionDetails(
  source: ActionSource,
  trigger: SwipeActionTrigger,
  edge: SwipeActionSide,
  destructive: boolean,
): SwipeActionDetails {
  const base = actionDetails(source);
  return {
    get source() {
      return base.source;
    },
    get defaultPrevented() {
      return base.defaultPrevented;
    },
    preventDefault() {
      base.preventDefault();
    },
    trigger,
    edge,
    destructive,
  };
}

export function resolveSwipeAction(
  options: Pick<SwipeActionsOptions, "leading" | "trailing">,
  actionId: string,
): { action: SwipeAction; edge: SwipeActionSide } | undefined {
  const leading = options.leading?.find((item) => item.id === actionId);
  if (leading) return { action: leading, edge: "leading" };
  const trailing = options.trailing?.find((item) => item.id === actionId);
  if (trailing) return { action: trailing, edge: "trailing" };
  return undefined;
}

export function shouldCollapseAction(action: SwipeAction): boolean {
  return action.collapseOnTrigger ?? Boolean(action.destructive);
}

export function shouldCloseAction(action: SwipeAction): boolean {
  return action.closeOnTrigger ?? true;
}

/** Minimum visible action width in points. Mirrors the native slot plan. */
export const minimumSwipeActionExtent = 44;

export interface SwipeActionSlotPlan {
  visibleCount: number;
  directCount: number;
  trayWidth: number;
  slotWidth: number;
}

/**
 * Mirrors planSwipeActionSlots on iOS and Android.
 * Uses the configured width when every action fits under 82% of the row.
 * Otherwise grows the tray up to the row width so each visible action is at least 44.
 * When actions still cannot fit, the last slot opens a menu with the remaining actions.
 */
export function planSwipeActionSlots(
  actionCount: number,
  actionWidth: number,
  rowWidth: number,
): SwipeActionSlotPlan {
  if (actionCount <= 0 || !(rowWidth > 0)) {
    return { visibleCount: 0, directCount: 0, trayWidth: 0, slotWidth: 0 };
  }
  const extent = Math.max(minimumSwipeActionExtent, actionWidth);
  const cap = rowWidth * 0.82;
  const preferred = actionCount * extent;
  if (preferred <= cap) {
    return { visibleCount: actionCount, directCount: actionCount, trayWidth: preferred, slotWidth: extent };
  }
  const fitted = Math.max(1, Math.floor(rowWidth / minimumSwipeActionExtent));
  const visibleCount = Math.min(actionCount, fitted);
  const minimumTray = visibleCount * minimumSwipeActionExtent;
  const trayWidth = Math.min(rowWidth, Math.max(minimumTray, Math.min(cap, rowWidth)));
  const directCount = actionCount > visibleCount ? visibleCount - 1 : visibleCount;
  return { visibleCount, directCount, trayWidth, slotWidth: trayWidth / visibleCount };
}

export function resolveSwipeActionTone(action: SwipeAction): SwipeActionTone {
  return action.tone ?? (action.destructive ? "danger" : "default");
}

/** Coordinates open rows in JS for controller `closeAll()` and unit/harness tests. */
export function createSwipeGroupCoordinator() {
  const rows = new Map<string, (source: ActionSource) => void>();
  let activeKey: string | undefined;

  return {
    register(key: string, close: (source: ActionSource) => void) {
      rows.set(key, close);
      return () => {
        if (rows.get(key) === close) rows.delete(key);
        if (activeKey === key) activeKey = undefined;
      };
    },
    notifyOpened(key: string, source: ActionSource = "user") {
      if (activeKey !== undefined && activeKey !== key) {
        rows.get(activeKey)?.(source);
      }
      activeKey = key;
    },
    notifyClosed(key: string) {
      if (activeKey === key) activeKey = undefined;
    },
    closeAll(source: ActionSource = "api") {
      activeKey = undefined;
      for (const close of rows.values()) close(source);
    },
    get activeRow() {
      return activeKey;
    },
  };
}

export type SwipeGroupCoordinator = ReturnType<typeof createSwipeGroupCoordinator>;

type SettleOpen = (
  status: ChangeStatus,
  expected: SwipeEdge,
) => ActionStatus | Promise<ActionStatus>;

export interface SwipeTriggerOutcome {
  status: ActionStatus;
  collapse: boolean;
  close: boolean;
  edge?: SwipeActionSide;
}

export function createSwipeActionsModel(
  options: () => SwipeActionsOptions,
  changed = () => {},
  settle: SettleOpen = () => "refused",
) {
  let collapsed = false;

  const hasActions = (edge: SwipeEdge) => {
    const current = options();
    if (edge === "leading") return (current.leading?.length ?? 0) > 0;
    if (edge === "trailing") return (current.trailing?.length ?? 0) > 0;
    return true;
  };

  const sanitizeEdge = (edge: SwipeEdge | undefined): SwipeEdge | undefined => {
    if (edge === undefined) return undefined;
    return hasActions(edge) ? edge : "none";
  };

  const openStore = createValueStore<SwipeEdge>(() => {
    const current = options();
    return {
      value: sanitizeEdge(current.openEdge),
      defaultValue: sanitizeEdge(current.defaultOpenEdge),
      disabled: current.disabled || collapsed,
      onValueChange: current.onOpenChange,
    };
  }, "none");

  const getOpenEdge = (): SwipeEdge => {
    if (collapsed) return "none";
    const current = openStore.get();
    return hasActions(current) ? current : "none";
  };

  function setOpenEdge(edge: SwipeEdge, source: ActionSource = "api") {
    const current = options();
    if (current.disabled || collapsed) {
      return { status: "disabled" as ChangeStatus, settled: "disabled" as ActionStatus };
    }
    if (edge !== "none" && !hasActions(edge)) {
      return { status: "unavailable" as ChangeStatus, settled: "unavailable" as ActionStatus };
    }
    const status = openStore.change(edge, source);
    if (status === "accepted" || status === "requested") changed();
    const settled = status === "requested" ? settle(status, edge) : status;
    return { status, settled };
  }

  function trigger(
    actionId: string,
    source: ActionSource = "api",
    triggerKind: SwipeActionTrigger = source === "agent" ? "agent" : source === "user" ? "tap" : "api",
  ): SwipeTriggerOutcome {
    const current = options();
    if (current.disabled || collapsed) {
      return { status: "disabled", collapse: false, close: false };
    }
    const resolved = resolveSwipeAction(current, actionId);
    if (!resolved) {
      return { status: "unavailable", collapse: false, close: false };
    }
    const { action, edge } = resolved;
    const details = swipeActionDetails(source, triggerKind, edge, Boolean(action.destructive));
    action.onPress?.(details);
    if (!details.defaultPrevented) {
      current.onAction?.(action.id, details);
    }
    if (details.defaultPrevented) {
      return { status: "refused", collapse: false, close: false, edge };
    }
    const collapse = shouldCollapseAction(action);
    const close = !collapse && shouldCloseAction(action);
    if (collapse) {
      collapsed = true;
      if (openStore.get() !== "none") openStore.change("none", source);
      changed();
    } else if (close && openStore.get() !== "none") {
      openStore.change("none", source);
      changed();
    } else if (!collapse && !close && openStore.get() !== edge) {
      // A full swipe that does not close or collapse settles on that action's open tray.
      openStore.change(edge, source);
      changed();
    }
    return { status: "accepted", collapse, close, edge };
  }

  function collapseRow(actionId?: string, source: ActionSource = "api"): ActionStatus {
    const current = options();
    if (current.disabled) return "disabled";
    if (collapsed) return "accepted";
    collapsed = true;
    if (openStore.get() !== "none") openStore.change("none", source);
    changed();
    if (actionId !== undefined) {
      // Native host fires onCollapseComplete when animation finishes; pure model tracks state.
    }
    return "accepted";
  }

  function resetRow(): ActionStatus {
    const current = options();
    if (current.disabled) return "disabled";
    if (!collapsed && openStore.get() === "none") return "accepted";
    collapsed = false;
    openStore.change("none", "api");
    changed();
    return "accepted";
  }

  return {
    snapshot: openStore.snapshot,
    get: getOpenEdge,
    isCollapsed: () => collapsed,
    setOpenEdge,
    trigger,
    collapse: collapseRow,
    reset: resetRow,
    actions: {
      open: (edge, source = "api") => setOpenEdge(edge, source).status,
      close: (source = "api") => setOpenEdge("none", source).status,
      trigger: (actionId, source = "api") => trigger(actionId, source).status,
      collapse: (actionId, source = "api") => collapseRow(actionId, source),
      reset: () => resetRow(),
    } satisfies SwipeActionsActions,
  };
}
