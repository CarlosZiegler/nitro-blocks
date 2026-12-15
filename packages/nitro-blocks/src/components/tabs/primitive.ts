import {
  activate,
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
  type ChangeStatus,
  type ValueOptions,
} from "../../core";
import { createValueStore } from "../../core/value-store";

/** `underline` for content sections, `pill` for a segmented look, `glass` for a pill floating over media. */
export type TabsVariant = "underline" | "pill" | "glass";
export type TabsSize = "sm" | "md" | "lg";
export type TabItem = { key: string; label: string; disabled?: boolean };

export type TabsState = {
  disabled: boolean;
  /** The selected key. */
  value: string;
  /** This tab is the selected one (tab and label parts only). */
  selected: boolean;
};
export type TabsActions = {
  select(key: string, source?: ActionSource): ChangeStatus;
  next(source?: ActionSource): ChangeStatus;
  previous(source?: ActionSource): ChangeStatus;
};

export const tabsPrimitive = definePrimitive<TabsState, TabsActions>()({
  parts: ["root", "list", "tab", "label", "indicator", "panel"],
});

export function isTabKey(input: unknown): input is string {
  return typeof input === "string" && input.length > 0;
}

export function enabledTabKeys(items: readonly TabItem[]) {
  return items.filter((item) => !item.disabled).map((item) => item.key);
}

function firstTabKey(items: readonly TabItem[]) {
  return items.find((item) => !item.disabled)?.key ?? items[0]?.key ?? "";
}

export function resolveTabSelection(items: readonly TabItem[], value: string | undefined, local: string) {
  if (value !== undefined) return value;
  return items.some((item) => item.key === local && !item.disabled) ? local : firstTabKey(items);
}

/** Reconcile uncontrolled selection after an item change without treating it as an interaction. */
export function createTabsSelection(read: () => ValueOptions<string> & { items: readonly TabItem[] }) {
  const model = createValueStore(read, firstTabKey(read().items));
  const get = () => {
    const { value, items } = read();
    return resolveTabSelection(items, value, model.snapshot.getSnapshot());
  };
  return {
    snapshot: model.snapshot,
    get,
    change: model.change,
    reconcile() {
      if (read().value === undefined) model.snapshot.set(get());
    },
  };
}

export function selectTab(
  disabled: boolean,
  key: string,
  enabledKeys: readonly string[],
  source: ActionSource,
  onSelect?: (key: string, details: ActionDetails) => void,
): ActionStatus {
  if (disabled) return "disabled";
  if (!enabledKeys.includes(key)) return "unavailable";
  return activate(false, source, (details) => onSelect?.(key, details));
}

/** A forward step recovers at the first enabled tab when the current key is unavailable. */
export function neighborTab(current: string, delta: number, enabledKeys: readonly string[]) {
  const index = enabledKeys.indexOf(current);
  if (index < 0) return delta > 0 ? enabledKeys[0] : undefined;
  return enabledKeys[index + delta];
}

export function moveTab(
  disabled: boolean,
  current: string,
  delta: number,
  enabledKeys: readonly string[],
  source: ActionSource,
  onSelect?: (key: string, details: ActionDetails) => void,
): ActionStatus {
  const next = neighborTab(current, delta, enabledKeys);
  if (next === undefined) return "unavailable";
  return selectTab(disabled, next, enabledKeys, source, onSelect);
}

export type Frame = { x: number; y: number; width: number; height: number };

/**
 * Where the indicator sits for the selected tab's frame: a thumb inset inside the tab for `pill`
 * and `glass`, a line under the label for `underline`.
 */
export function indicatorFrame(
  variant: TabsVariant,
  tab: Frame,
  metrics: { inset: number; line: number; padding: number },
): Frame {
  if (variant === "underline") {
    const width = Math.max(tab.width - metrics.padding * 2, 0);
    return { x: tab.x + metrics.padding, y: tab.y + tab.height - metrics.line, width, height: metrics.line };
  }
  return {
    x: tab.x + metrics.inset,
    y: tab.y + metrics.inset,
    width: Math.max(tab.width - metrics.inset * 2, 0),
    height: Math.max(tab.height - metrics.inset * 2, 0),
  };
}

/**
 * How the indicator reaches `target` from the frame it is laid out at. Tabs of the same size only
 * slide, so the move is a translation the platform animates without a layout pass per frame; a
 * new size needs a new frame.
 */
export function indicatorMove(
  anchor: Frame | undefined,
  target: Frame,
): { kind: "translate"; x: number } | { kind: "frame" } {
  const close = (a: number, b: number) => Math.abs(a - b) < 0.5;
  if (
    anchor !== undefined &&
    close(anchor.y, target.y) &&
    close(anchor.width, target.width) &&
    close(anchor.height, target.height)
  ) {
    return { kind: "translate", x: target.x - anchor.x };
  }
  return { kind: "frame" };
}

export function sameFrame(a: Frame | undefined, b: Frame) {
  return (
    a !== undefined && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
  );
}
