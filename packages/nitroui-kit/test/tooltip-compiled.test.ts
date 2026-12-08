import { afterEach, expect, test } from "bun:test";
import { createElement } from "react";
import { createRegistry } from "../src/agent/registry";
import { tooltipPrimitive } from "../src/components/tooltip/primitive";
import { compileForRenderTest } from "./compiled-renderer";

const { components, render, flush, nativeProps, takeNativeCalls } = await compileForRenderTest<{
  AgentProvider: typeof import("../src/agent").AgentProvider;
  ThemeProvider: typeof import("../src/theme").ThemeProvider;
  Tooltip: typeof import("../src/components/tooltip").Tooltip;
  IconButton: typeof import("../src/components/icon-button").IconButton;
  Chip: typeof import("../src/components/chip").Chip;
}>(`
  export { AgentProvider } from "../src/agent";
  export { ThemeProvider } from "../src/theme";
  export { Tooltip } from "../src/components/tooltip";
  export { IconButton } from "../src/components/icon-button";
  export { Chip } from "../src/components/chip";
`);
const { AgentProvider, ThemeProvider, Tooltip, IconButton, Chip } = components;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

afterEach(async () => {
  render(null);
  // Let the shared warm-up window pass so the next test starts cold.
  await sleep(450);
  takeNativeCalls();
});

function mount(props: Record<string, unknown> = {}, child?: "chip") {
  const registry = createRegistry();
  registry.setForeground("home");
  const api = tooltipPrimitive.createApi();
  const changes: string[] = [];
  render(createElement(
    AgentProvider, { registry, route: "home" },
    createElement(ThemeProvider, { scheme: "light" },
      createElement(Tooltip.Root, {
        content: "Archive conversation",
        agentId: "archive-tip",
        api,
        delay: 20,
        closeDelay: 20,
        touchDuration: 30,
        onOpenChange: (open: boolean, details: { source: string; reason?: string }) =>
          changes.push(`${open}:${details.source}:${details.reason ?? "-"}`),
        ...props,
      }, child === "chip"
        ? createElement(Chip.Root, { label: "Draft", selectable: true })
        : createElement(IconButton.Root, { label: "Archive", icon: "archivebox", onPress() {} })),
    ),
  ));
  return { registry, api, changes };
}

const anchor = () => nativeProps("KitTooltipAnchor")!;
const panel = () => nativeProps("KitFloatingPanel")!;

test("the tooltip text becomes the hint of the control inside, not of nested parts", () => {
  mount();
  expect(nativeProps("KitPressable", "Archive")?.hint).toBe("Archive conversation");
  render(null);
  mount({ disabled: true });
  expect(nativeProps("KitPressable", "Archive")?.hint).toBeUndefined();
});

test("a long press shows it at once with a haptic and hides it after the finger lifts", async () => {
  const { changes } = mount();
  // The anchor host must exist before the panel can open.
  expect(panel().open).toBe(false);
  flush(() => (anchor().onLongPress as () => void)());
  expect(panel().open).toBe(true);
  expect(takeNativeCalls()).toEqual(["impact:light"]);
  flush(() => (anchor().onLongPressEnd as () => void)());
  expect(panel().open).toBe(true);
  await sleep(60);
  expect(panel().open).toBe(false);
  expect(changes).toEqual(["true:user:long-press", "false:user:timeout"]);
});

test("hover and focus show it after the delay, without a haptic", async () => {
  const { changes } = mount();
  flush(() => (anchor().onHoverChange as (inside: boolean) => void)(true));
  expect(panel().open).toBe(false);
  await sleep(40);
  expect(panel().open).toBe(true);
  flush(() => (anchor().onHoverChange as (inside: boolean) => void)(false));
  await sleep(40);
  expect(panel().open).toBe(false);
  expect(takeNativeCalls()).toEqual([]);
  expect(changes).toEqual(["true:user:hover", "false:user:timeout"]);
});

test("a plain tooltip lets touches through and stays out of assistive technology", () => {
  mount();
  expect(panel().interactive).toBe(false);
  expect(panel().accessibilityHidden).toBe(true);
  expect(panel().placement).toBe("top");
  expect(panel().arrowSize).toBeGreaterThan(0);
});

test("a rich tooltip persists until a press outside it, and runs its action", async () => {
  let acted = 0;
  const { changes } = mount({
    variant: "rich",
    title: "Archive",
    actionLabel: "Learn more",
    onAction: () => { acted += 1; },
    placement: "bottom",
    arrow: false,
  });
  expect(panel().interactive).toBe(true);
  expect(panel().accessibilityHidden).toBe(false);
  expect(panel().arrowSize).toBe(0);
  expect(nativeProps("KitPressable", "Archive")?.hint).toBe("Archive. Archive conversation");
  flush(() => (anchor().onLongPress as () => void)());
  flush(() => (anchor().onLongPressEnd as () => void)());
  await sleep(60);
  expect(panel().open).toBe(true);
  flush(() => (panel().onDismiss as (reason: string) => void)("outside"));
  expect(panel().open).toBe(false);
  await sleep(450);
  flush(() => (anchor().onLongPress as () => void)());
  flush(() => (nativeProps("KitSemantics", "Learn more")!.onActivate as () => void)());
  expect(acted).toBe(1);
  expect(panel().open).toBe(false);
  expect(changes).toEqual(["true:user:long-press", "false:user:overlay", "true:user:long-press", "false:user:action"]);
});

test("the controller and the agent open and close it; a disabled tooltip refuses", async () => {
  const { api, registry } = mount();
  flush(() => api.current?.open());
  expect(panel().open).toBe(true);
  flush(() => api.current?.close());
  expect(panel().open).toBe(false);
  const [tip] = registry.query({ role: "tooltip" });
  expect(tip?.name).toBe("Archive conversation");
  expect(await registry.act({ steps: [{ ref: tip!.ref, action: "open" }] })).toEqual([{ status: "accepted" }]);
  expect(panel().open).toBe(true);
  expect(takeNativeCalls()).toEqual([]);
  render(null);
  const disabled = mount({ disabled: true });
  expect(disabled.api.current?.open()).toBe("disabled");
  flush(() => (anchor().onLongPress as () => void)());
  expect(panel().open).toBe(false);
});

test("a geometry report makes the panel ready and a semantics-based control gets the hint", () => {
  mount({}, "chip");
  expect(nativeProps("KitSemantics", "Draft")?.hint).toBe("Archive conversation");
  expect(panel().ready).toBe(false);
  flush(() => (anchor().onLongPress as () => void)());
  expect(panel().ready).toBe(false);
  flush(() => (panel().onGeometry as (geometry: object) => void)({ side: "bottom", available: 300, anchorWidth: 80, anchorHeight: 32 }));
  expect(panel().ready).toBe(true);
});
