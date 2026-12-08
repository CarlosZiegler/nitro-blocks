import type { Confirmation } from "../../agent/registry";
import {
  activate,
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
} from "../../core";

export type MenuItem = {
  id: string;
  label: string;
  onPress(details: ActionDetails): void;
  disabled?: boolean;
  destructive?: boolean;
  icon?: string;
  selected?: boolean;
  confirm?: Confirmation;
};
export type MenuSubmenu = {
  id: string;
  label: string;
  icon?: string;
  disabled?: boolean;
  items: readonly MenuEntry[];
};
export type MenuEntry = MenuItem | MenuSubmenu;
export type MenuGroup = { label?: string; items: readonly MenuEntry[] };

export function menuActions(groups: readonly MenuGroup[]): MenuItem[] {
  function collect(items: readonly MenuEntry[], disabled: boolean): MenuItem[] {
    return items.flatMap((item) =>
      "items" in item
        ? collect(item.items, disabled || !!item.disabled)
        : [disabled ? { ...item, disabled: true } : item],
    );
  }
  return groups.flatMap((group) => collect(group.items, false));
}
export type MenuState = { open: boolean; disabled: boolean };
export type MenuActions = {
  open(source?: ActionSource): ActionStatus;
  close(source?: ActionSource): ActionStatus;
  press(id: string, source?: ActionSource): ActionStatus;
};
export const menuPrimitive = definePrimitive<MenuState, MenuActions>()({
  parts: ["trigger", "content", "group", "item", "label", "separator"],
});

export function pressMenuItem(state: MenuState, item: MenuItem | undefined, source: ActionSource) {
  if (!state.open) return "unavailable";
  return activate(state.disabled || !!item?.disabled, source, item?.onPress);
}
