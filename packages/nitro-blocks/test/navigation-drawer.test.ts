import { afterEach, expect, test } from "bun:test";
import { createElement } from "react";
import { createRegistry } from "../src/agent/registry";
import {
  canSelectItem,
  closesOnSelect,
  drawerRequestReason,
  groupDrawerItems,
  navigationDrawerPrimitive,
  resolveDrawerMode,
  withDrawerReason,
  type NavigationDrawerItem,
} from "../src/components/navigation-drawer/primitive";
import { actionDetails } from "../src/core";
import { compileForRenderTest } from "./compiled-renderer";

const items: NavigationDrawerItem[] = [
  { key: "inbox", label: "Inbox", icon: "tray", badge: 12, badgeLabel: "12 unread" },
  { key: "starred", label: "Starred", icon: "star" },
  { key: "work", label: "Work", section: "Labels" },
  { key: "archive", label: "Archive", section: "Labels", disabled: true },
];

test("resolves auto to modal on compact widths and permanent from the breakpoint", () => {
  expect(resolveDrawerMode("auto", 390)).toBe("modal");
  expect(resolveDrawerMode(undefined, 839)).toBe("modal");
  expect(resolveDrawerMode("auto", 840)).toBe("permanent");
  expect(resolveDrawerMode("auto", 700, 600)).toBe("permanent");
  expect(resolveDrawerMode("dismissible", 390)).toBe("dismissible");
  expect(resolveDrawerMode("modal", 1200)).toBe("modal");
});

test("groups items by section in order and gates selection", () => {
  expect(groupDrawerItems(items).map((section) => [section.title, section.items.map((item) => item.key)])).toEqual([
    [undefined, ["inbox", "starred"]],
    ["Labels", ["work", "archive"]],
  ]);
  expect(canSelectItem(items, "work", false)).toBe("accepted");
  expect(canSelectItem(items, "archive", false)).toBe("disabled");
  expect(canSelectItem(items, "missing", false)).toBe("unavailable");
  expect(canSelectItem(items, "work", true)).toBe("disabled");
  expect(closesOnSelect("modal", undefined)).toBe(true);
  expect(closesOnSelect("dismissible", undefined)).toBe(false);
  expect(closesOnSelect("permanent", true)).toBe(true);
  expect(drawerRequestReason("swipe")).toBe("swipe");
  expect(drawerRequestReason("overlay")).toBe("overlay");
  expect(drawerRequestReason("escape")).toBe("escape");
  expect(withDrawerReason(actionDetails("user"), "trigger").reason).toBe("trigger");
});

const { components, render, flush, nativeProps, nativeHosts, takeNativeCalls } = await compileForRenderTest<{
  AgentProvider: typeof import("../src/agent").AgentProvider;
  ThemeProvider: typeof import("../src/theme").ThemeProvider;
  NavigationDrawer: typeof import("../src/components/navigation-drawer").NavigationDrawer;
}>(`
  export { AgentProvider } from "../src/agent";
  export { ThemeProvider } from "../src/theme";
  export { NavigationDrawer } from "../src/components/navigation-drawer";
`);
const { AgentProvider, ThemeProvider, NavigationDrawer } = components;

afterEach(() => {
  render(null);
  (globalThis as { __kitViewport?: unknown }).__kitViewport = undefined;
});

function mount(props: Record<string, unknown>, reducedMotion = false) {
  const registry = createRegistry();
  registry.setForeground("home");
  const api = navigationDrawerPrimitive.createApi();
  const changes: string[] = [];
  const draw = (extra: Record<string, unknown> = {}) => render(createElement(
    AgentProvider, { registry, route: "home" },
    createElement(ThemeProvider, { scheme: "light", reducedMotion },
      createElement(NavigationDrawer.Root, {
        label: "Mailboxes",
        items,
        agentId: "drawer",
        api,
        onOpenChange: (open: boolean, details: { source: string; reason?: string }) =>
          changes.push(`open:${open}:${details.source}:${details.reason ?? "-"}`),
        onValueChange: (key: string, details: { source: string }) => changes.push(`value:${key}:${details.source}`),
        ...props,
        ...extra,
      }, createElement(NavigationDrawer.Trigger, { label: "Open mailboxes" })),
    ),
  ));
  draw();
  return { registry, api, changes, draw };
}

test("a modal drawer opens from its trigger, selects an item, closes and reports reasons", () => {
  const { api, changes } = mount({ defaultValue: "inbox" });
  const host = () => nativeProps("KitDrawer")!;
  expect(host().mode).toBe("modal");
  expect(host().open).toBe(false);
  expect(host().scrimColor).toBeDefined();
  const trigger = nativeProps("KitPressable", "Open mailboxes")!;
  flush(() => (trigger.onPress as (touch: boolean) => void)(true));
  expect(host().open).toBe(true);
  expect(takeNativeCalls()).toContain("impact:light");
  const work = nativeProps("KitSemantics", "Work")!;
  expect(work.selected).toBe(false);
  flush(() => (work.onActivate as () => void)());
  expect(nativeProps("KitSemantics", "Work")!.selected).toBe(true);
  expect(nativeProps("KitSemantics", "Inbox")!.value).toBe("12 unread");
  expect(host().open).toBe(false);
  expect(takeNativeCalls()).toEqual(["selection"]);
  expect(changes).toEqual(["open:true:user:trigger", "value:work:user", "open:false:user:select"]);
  expect(api.current?.select("archive")).toBe("disabled");
});

test("native swipe, scrim and escape requests go through onOpenChange, and a refused one is restored", () => {
  let allow = true;
  const { changes } = mount({
    onOpenChange: (open: boolean, details: { reason?: string; preventDefault(): void }) => {
      changes.push(`${open}:${details.reason}`);
      if (!allow) details.preventDefault();
    },
  });
  const host = () => nativeProps("KitDrawer")!;
  const request = (open: boolean, reason: string) => flush(() => (host().onOpenRequest as (o: boolean, r: string) => void)(open, reason));
  request(true, "swipe");
  expect(host().open).toBe(true);
  request(false, "overlay");
  expect(host().open).toBe(false);
  request(true, "swipe");
  request(false, "escape");
  allow = false;
  const revision = host().revision as number;
  request(true, "swipe");
  expect(host().open).toBe(false);
  expect(host().revision).toBe(revision + 1);
  expect(changes).toEqual(["true:swipe", "false:overlay", "true:swipe", "false:escape", "true:swipe"]);
});

test("auto becomes permanent on a wide screen, insets the content and hides the trigger", () => {
  (globalThis as { __kitViewport?: unknown }).__kitViewport = { x: 0, y: 0, width: 1024, height: 768 };
  mount({ width: 280 });
  const host = nativeProps("KitDrawer")!;
  expect(host.mode).toBe("permanent");
  expect(host.open).toBe(true);
  expect((host.layout as { paddingLeft?: number }).paddingLeft).toBe(280);
  expect(nativeProps("KitPressable", "Open mailboxes")).toBeUndefined();
  // The edge the native host reports moves the inset to the right in a right-to-left layout.
  flush(() => (host.onEdge as (right: boolean) => void)(true));
  expect((nativeProps("KitDrawer")!.layout as { paddingRight?: number }).paddingRight).toBe(280);
});

test("dismissible insets the content only while open and stays open on select", () => {
  const { api } = mount({ mode: "dismissible" });
  const layout = () => nativeProps("KitDrawer")!.layout as { paddingLeft?: number };
  expect(layout().paddingLeft).toBe(0);
  flush(() => api.current?.open());
  expect(layout().paddingLeft).toBe(304);
  flush(() => api.current?.select("starred"));
  expect(nativeProps("KitDrawer")!.open).toBe(true);
});

test("the agent opens, selects by key and sees the enabled items as options", async () => {
  const { registry } = mount({});
  const [drawer] = registry.query({ role: "navigation" });
  expect(drawer?.options?.map((option) => option.key)).toEqual(["inbox", "starred", "work"]);
  expect(await registry.act({ steps: [{ ref: drawer!.ref, action: "open" }] })).toEqual([{ status: "accepted" }]);
  expect(nativeProps("KitDrawer")!.open).toBe(true);
  const [again] = registry.query({ role: "navigation" });
  expect(await registry.act({ steps: [{ ref: again!.ref, action: "select", args: "starred" }] })).toEqual([{ status: "accepted" }]);
  expect(nativeProps("KitSemantics", "Starred")!.selected).toBe(true);
  expect(takeNativeCalls()).toEqual([]);
});

test("reduced motion reaches the host and the panel keeps its spoken name", () => {
  mount({}, true);
  const host = nativeProps("KitDrawer")!;
  expect((host.motion as { reduced: boolean }).reduced).toBe(true);
  expect(host.label).toBe("Mailboxes");
  expect(nativeHosts("KitDrawerPanel")).toHaveLength(1);
  expect(nativeProps("KitSemantics", "Mailboxes")?.role).toBe("group");
});
