import { definePrimitive, type ActionDetails, type ActionSource, type ActionStatus, type ChangeStatus } from "../../core";
import type { DrawerMode } from "./NativeDrawer.nitro";

/** `auto` is `modal` on compact widths and `permanent` from `wideBreakpoint` on. */
export type NavigationDrawerMode = "auto" | DrawerMode;

export type NavigationDrawerItem = {
  key: string;
  label: string;
  /** An SF Symbol name (with the kit's Android glyph fallback). Decorative. */
  icon?: string;
  /** A count or short status after the label, e.g. `12` or "New". */
  badge?: string | number;
  /** The spoken form of the badge, e.g. "12 unread". Defaults to the badge text. */
  badgeLabel?: string;
  /** Items with the same section are grouped under its heading, in order of first appearance. */
  section?: string;
  disabled?: boolean;
};

/**
 * Why the drawer opened or closed: `trigger` (its menu button), `swipe` (an edge swipe or a drag),
 * `overlay` (a press on the scrim), `escape` (Escape, the VoiceOver escape gesture or Android
 * back) or `select` (an item was chosen). Controller and agent calls leave it out.
 */
export type NavigationDrawerChangeReason = "trigger" | "swipe" | "overlay" | "escape" | "select";

export interface NavigationDrawerChangeDetails extends ActionDetails {
  readonly reason?: NavigationDrawerChangeReason;
}

export type NavigationDrawerState = {
  open: boolean;
  /** The resolved presentation for the current width. */
  mode: DrawerMode;
  disabled: boolean;
  value: string | null;
};

export type NavigationDrawerActions = {
  open(source?: ActionSource): ChangeStatus;
  close(source?: ActionSource): ChangeStatus;
  toggle(source?: ActionSource): ChangeStatus;
  select(key: string, source?: ActionSource): ChangeStatus;
};

export const navigationDrawerPrimitive = definePrimitive<NavigationDrawerState, NavigationDrawerActions>()({
  parts: ["root", "content", "panel", "header", "section", "sectionTitle", "item", "itemIcon", "itemLabel", "itemBadge", "trigger"],
});

/** Material's expanded window class starts at 840 points; below it the drawer is modal. */
export const defaultWideBreakpoint = 840;

export function resolveDrawerMode(mode: NavigationDrawerMode | undefined, width: number, wideBreakpoint = defaultWideBreakpoint): DrawerMode {
  if (mode && mode !== "auto") return mode;
  return width >= wideBreakpoint ? "permanent" : "modal";
}

export type NavigationDrawerSection = { title?: string; items: NavigationDrawerItem[] };

/** Group items by `section`, keeping the order in which sections and items first appear. */
export function groupDrawerItems(items: readonly NavigationDrawerItem[]): NavigationDrawerSection[] {
  const sections: NavigationDrawerSection[] = [];
  const index = new Map<string | undefined, NavigationDrawerSection>();
  for (const item of items) {
    let section = index.get(item.section);
    if (!section) {
      section = { title: item.section, items: [] };
      index.set(item.section, section);
      sections.push(section);
    }
    section.items.push(item);
  }
  return sections;
}

/** Whether a key names an item a person can choose now. */
export function canSelectItem(items: readonly NavigationDrawerItem[], key: string, disabled: boolean): ActionStatus {
  if (disabled) return "disabled";
  const item = items.find((candidate) => candidate.key === key);
  if (!item) return "unavailable";
  return item.disabled ? "disabled" : "accepted";
}

/** A modal drawer closes once an item is chosen; one beside the content stays. */
export function closesOnSelect(mode: DrawerMode, closeOnSelect: boolean | undefined) {
  return closeOnSelect ?? mode === "modal";
}

/** Attach the reason to the details an `onOpenChange` handler receives. */
export function withDrawerReason<Details extends ActionDetails>(details: Details, reason: NavigationDrawerChangeReason | undefined) {
  if (reason !== undefined) Object.defineProperty(details, "reason", { value: reason, enumerable: true });
  return details as Details & { readonly reason?: NavigationDrawerChangeReason };
}

/** Map a native request reason to the public one. */
export function drawerRequestReason(reason: string): NavigationDrawerChangeReason {
  return reason === "overlay" || reason === "escape" ? reason : "swipe";
}
