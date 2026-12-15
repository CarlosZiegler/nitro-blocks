import type { MenuNode } from "./NativeMenu.nitro";
import type { MenuEntry, MenuGroup } from "./primitive";

/** Parent indices preserve arbitrary nested menus without recursive bridge types. */
export function menuNodes(groups: readonly MenuGroup[]): MenuNode[] {
  const nodes: MenuNode[] = [];
  function append(items: readonly MenuEntry[], parent: number, disabled: boolean) {
    for (const item of items) {
      const submenu = "items" in item;
      const index = nodes.length;
      const itemDisabled = disabled || !!item.disabled;
      nodes.push({
        parent,
        kind: submenu ? "submenu" : "item",
        label: item.label,
        id: item.id,
        icon: item.icon,
        disabled: itemDisabled,
        destructive: !submenu && !!item.destructive,
        selected: !submenu && !!item.selected,
      });
      if (submenu) append(item.items, index, itemDisabled);
    }
  }
  for (const group of groups) {
    if (!group.items.length) continue;
    const index = nodes.length;
    nodes.push({
      parent: -1,
      kind: "group",
      label: group.label ?? "",
      id: "",
      icon: undefined,
      disabled: false,
      destructive: false,
      selected: false,
    });
    append(group.items, index, false);
  }
  return nodes;
}
