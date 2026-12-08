import { expect, test } from "bun:test";
import { resolvePartStyle } from "../src/parts";
import { defaultTokens } from "../src/theme/tokens";
import {
  accordionPrimitive,
  collapseAccordionKey,
  expandAccordionKey,
  isAccordionKey,
  normalizeAccordionValue,
  sameAccordionValue,
  toggleAccordionKey,
} from "../src/components/accordion/primitive";
import { accordionInset, accordionMetrics, accordionStyles } from "../src/components/accordion/styles";

const tokens = defaultTokens.light;
const kotlin = () => Bun.file(new URL(
  "../android/src/main/java/com/margelo/nitro/uikit/layout/HybridNativeCollapsible.kt",
  import.meta.url,
)).text();

test("accordion parts cover the item, its trigger and its content", () => {
  expect([...accordionPrimitive.parts]).toEqual([
    "root",
    "item",
    "trigger",
    "heading",
    "title",
    "description",
    "indicator",
    "content",
  ]);
});

test("single mode keeps at most one item open and can close it", () => {
  expect(expandAccordionKey("single", [], "a")).toEqual(["a"]);
  expect(expandAccordionKey("single", ["a"], "b")).toEqual(["b"]);
  expect(toggleAccordionKey("single", ["a"], "a")).toEqual([]);
  expect(toggleAccordionKey("single", ["a"], "b")).toEqual(["b"]);
  expect(normalizeAccordionValue("single", ["a", "b"])).toEqual(["a"]);
});

test("multiple mode adds and removes keys independently", () => {
  expect(expandAccordionKey("multiple", ["a"], "b")).toEqual(["a", "b"]);
  expect(toggleAccordionKey("multiple", ["a", "b"], "a")).toEqual(["b"]);
  expect(collapseAccordionKey(["a", "b"], "c")).toEqual(["a", "b"]);
  expect(normalizeAccordionValue("multiple", ["a", "b"])).toEqual(["a", "b"]);
});

test("no-op changes return the same value so nothing re-renders", () => {
  const value = ["a"];
  expect(expandAccordionKey("single", value, "a")).toBe(value);
  expect(expandAccordionKey("multiple", value, "a")).toBe(value);
  expect(collapseAccordionKey(value, "b")).toBe(value);
  expect(sameAccordionValue(["a", "b"], ["b", "a"])).toBe(true);
  expect(sameAccordionValue(["a"], ["a", "b"])).toBe(false);
  expect(isAccordionKey("a")).toBe(true);
  expect(isAccordionKey("")).toBe(false);
});

test("triggers keep a 44 pt target and dim when disabled", () => {
  for (const size of ["sm", "md", "lg"] as const) {
    const trigger = resolvePartStyle(
      "trigger",
      { tokens, variant: "default", size, state: { expanded: false, disabled: false, first: true } },
      accordionStyles,
      undefined,
    );
    expect(trigger.layout.minHeight).toBe(accordionMetrics[size].height);
    expect(accordionMetrics[size].height).toBeGreaterThanOrEqual(44);
  }
  const disabled = resolvePartStyle(
    "trigger",
    { tokens, variant: "surface", size: "md", state: { expanded: false, disabled: true, first: true } },
    accordionStyles,
    undefined,
  );
  expect(disabled.style.opacity).toBe(tokens.opacity.disabled);
});

test("surface draws one card, splitted one card per item, default none", () => {
  const state = { expanded: false, disabled: false, first: true };
  const root = (variant: "default" | "surface" | "splitted") =>
    resolvePartStyle("root", { tokens, variant, size: "md", state }, accordionStyles, undefined);
  const item = (variant: "default" | "surface" | "splitted") =>
    resolvePartStyle("item", { tokens, variant, size: "md", state }, accordionStyles, undefined);
  expect(root("surface").style.background).toBe(tokens.colors.surface);
  expect(root("surface").style.cornerRadius).toBe(tokens.radius.card);
  expect(item("surface").style.background).toBeUndefined();
  expect(item("splitted").style.background).toBe(tokens.colors.surface);
  expect(root("splitted").layout.gap).toBe(tokens.spacing.sm);
  expect(root("default").style.background).toBeUndefined();
  expect(accordionInset(tokens, "default")).toBe(0);
  expect(accordionInset(tokens, "surface")).toBe(tokens.spacing.lg);
});

// Android execution requires the NDK. UIKit behavior is covered by the iOS harness.
test("the Android collapsible region clips its content", async () => {
  expect(await kotlin()).toContain("nativeState.clipsToBounds = true");
});
