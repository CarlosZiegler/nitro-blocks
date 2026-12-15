import { expect, test } from "bun:test";
import type { ActionSource, ValueOptions } from "../src/core";
import { resolvePartStyle } from "../src/parts";
import { defaultTokens } from "../src/theme/tokens";
import {
  createTabsSelection,
  enabledTabKeys,
  indicatorFrame,
  indicatorMove,
  isTabKey,
  moveTab,
  neighborTab,
  sameFrame,
  selectTab,
  type TabItem,
} from "../src/components/tabs/primitive";
import { tabsStyles } from "../src/components/tabs/styles";

const keys = ["overview", "activity", "settings"] as const;
const tokens = defaultTokens.light;

test("tabs select an enabled key and refuse a disabled group", () => {
  const sources: ActionSource[] = [];
  expect(
    selectTab(false, "activity", keys, "agent", (key, details) => {
      expect(key).toBe("activity");
      sources.push(details.source);
    }),
  ).toBe("accepted");
  expect(selectTab(true, "activity", keys, "user", () => sources.push("user"))).toBe("disabled");
  expect(selectTab(false, "missing", keys, "api")).toBe("unavailable");
  expect(sources).toEqual(["agent"]);
});

test("tabs move to the next and previous enabled key and stop at the ends", () => {
  const selected: string[] = [];
  expect(moveTab(false, "overview", 1, keys, "user", (key) => selected.push(key))).toBe("accepted");
  expect(moveTab(false, "activity", -1, keys, "api", (key) => selected.push(key))).toBe("accepted");
  expect(moveTab(false, "overview", -1, keys, "agent")).toBe("unavailable");
  expect(moveTab(false, "settings", 1, keys, "agent")).toBe("unavailable");
  expect(selected).toEqual(["activity", "overview"]);
  expect(neighborTab("missing", 1, keys)).toBe("overview");
  expect(neighborTab("missing", -1, keys)).toBeUndefined();
});

test("uncontrolled tabs reconcile removed keys silently and keep the new selection after reinsertion", () => {
  const changes: string[] = [];
  const items = keys.map((key) => ({ key, label: key }));
  const options: ValueOptions<string> & { items: TabItem[] } = {
    items,
    defaultValue: "activity",
    onValueChange: (value) => changes.push(value),
  };
  const selection = createTabsSelection(() => options);
  expect(selection.get()).toBe("activity");
  options.items = [items[2]!, items[0]!];
  expect(selection.get()).toBe("settings");
  selection.reconcile();
  options.items = items;
  expect(selection.get()).toBe("settings");
  expect(changes).toEqual([]);
  options.items = [];
  selection.reconcile();
  expect(selection.get()).toBe("");
  options.items = items;
  selection.reconcile();
  expect(selection.get()).toBe("overview");
  options.value = "missing";
  selection.reconcile();
  expect(selection.get()).toBe("missing");
  expect(selection.change("activity", "api")).toBe("requested");
  expect(changes).toEqual(["activity"]);
});

test("disabled tabs are skipped and keys must be non-empty strings", () => {
  expect(
    enabledTabKeys([
      { key: "a", label: "A" },
      { key: "b", label: "B", disabled: true },
      { key: "c", label: "C" },
    ]),
  ).toEqual(["a", "c"]);
  expect(isTabKey("a")).toBe(true);
  expect(isTabKey("")).toBe(false);
  expect(isTabKey(3)).toBe(false);
});

test("the indicator is an inset thumb for pill and glass and a line for underline", () => {
  const tab = { x: 100, y: 0, width: 80, height: 44 };
  const metrics = { inset: 2, line: 2, padding: 12 };
  expect(indicatorFrame("pill", tab, metrics)).toEqual({ x: 102, y: 2, width: 76, height: 40 });
  expect(indicatorFrame("glass", tab, metrics)).toEqual({ x: 102, y: 2, width: 76, height: 40 });
  expect(indicatorFrame("underline", tab, metrics)).toEqual({ x: 112, y: 42, width: 56, height: 2 });
  expect(indicatorFrame("pill", { x: 0, y: 0, width: 2, height: 2 }, metrics).width).toBe(0);
});

test("the indicator skips a move to the frame it already shows", () => {
  const frame = { x: 1, y: 2, width: 3, height: 4 };
  expect(sameFrame(undefined, frame)).toBe(false);
  expect(sameFrame({ ...frame }, frame)).toBe(true);
  expect(sameFrame({ ...frame, width: 5 }, frame)).toBe(false);
});

test("the indicator slides between tabs of one size and moves its frame for a new size", () => {
  const anchor = { x: 2, y: 2, width: 76, height: 40 };
  expect(indicatorMove(undefined, anchor)).toEqual({ kind: "frame" });
  expect(indicatorMove(anchor, { ...anchor, x: 162 })).toEqual({ kind: "translate", x: 160 });
  expect(indicatorMove(anchor, { ...anchor, x: 82.2, width: 76.3 })).toEqual({ kind: "translate", x: 80.2 });
  expect(indicatorMove(anchor, { ...anchor, x: 82, width: 90 })).toEqual({ kind: "frame" });
  expect(indicatorMove(anchor, { ...anchor, y: 10 })).toEqual({ kind: "frame" });
});

test("selected and disabled tabs resolve their own label color and opacity", () => {
  const context = (selected: boolean, disabled = false) => ({
    tokens,
    variant: "underline" as const,
    size: "md" as const,
    state: { disabled, value: "a", selected },
  });
  const selected = resolvePartStyle("label", context(true), tabsStyles, undefined);
  const idle = resolvePartStyle("label", context(false), tabsStyles, undefined);
  expect(selected.text.color).not.toBe(idle.text.color);
  for (const size of ["sm", "md", "lg"] as const) {
    const tab = resolvePartStyle("tab", { ...context(false), size }, tabsStyles, undefined);
    expect(tab.layout.minHeight ?? tab.layout.height ?? 0).toBeGreaterThanOrEqual(44);
    const glass = resolvePartStyle("list", { ...context(false), size, variant: "glass" }, tabsStyles, undefined);
    expect(glass.style.cornerRadius).toBe((glass.layout.height as number) / 2);
    expect(glass.layout.overflow).toBeUndefined();
    expect(glass.style).not.toHaveProperty("background");
  }
});
