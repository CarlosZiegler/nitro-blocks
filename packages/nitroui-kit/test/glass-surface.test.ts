import { expect, test } from "bun:test";
import type { ActionSource } from "../src/core";
import { resolvePartStyle } from "../src/parts";
import { defaultTokens } from "../src/theme/tokens";
import {
  glassSurfacePrimitive,
  pressToolbarAction,
  toolbarPaintsGlass,
  toolbarPrimitive,
} from "../src/components/glass-surface/primitive";
import { toolbarMetrics, toolbarStyles } from "../src/components/glass-surface/styles";

const tokens = defaultTokens.light;
const state = { glass: true, disabled: false, prominent: false, grouped: false };

test("toolbar parts cover the bar, its groups and its actions", () => {
  expect([...toolbarPrimitive.parts]).toEqual([
    "root",
    "leading",
    "title",
    "subtitle",
    "trailing",
    "group",
    "action",
    "actionLabel",
  ]);
  expect(glassSurfacePrimitive.parts).toEqual(["root"]);
});

test("glass is drawn only when the theme draws it and the variant is not solid", () => {
  expect(toolbarPaintsGlass("regular", "glass")).toBe(true);
  expect(toolbarPaintsGlass("clear", "glass")).toBe(true);
  expect(toolbarPaintsGlass("solid", "glass")).toBe(false);
  expect(toolbarPaintsGlass("regular", "opaque")).toBe(false);
});

test("an action delivers one press with its source and refuses when disabled", () => {
  const sources: ActionSource[] = [];
  expect(pressToolbarAction(false, "agent", (details) => sources.push(details.source))).toBe("accepted");
  expect(pressToolbarAction(true, "user", () => sources.push("user"))).toBe("disabled");
  expect(pressToolbarAction(false, "api")).toBe("unavailable");
  expect(pressToolbarAction(false, "user", (details) => details.preventDefault())).toBe("refused");
  expect(sources).toEqual(["agent"]);
});

test("every action keeps a 44 pt target and capsules are fully rounded", () => {
  for (const size of ["sm", "md", "lg"] as const) {
    const lone = resolvePartStyle("action", { tokens, variant: "regular", size, state }, toolbarStyles, undefined);
    expect(lone.layout.height).toBeGreaterThanOrEqual(44);
    expect(lone.layout.minWidth).toBeGreaterThanOrEqual(44);
    expect(lone.style.cornerRadius).toBe(toolbarMetrics[size].height / 2);
    const grouped = resolvePartStyle(
      "action",
      { tokens, variant: "regular", size, state: { ...state, grouped: true } },
      toolbarStyles,
      undefined,
    );
    expect(grouped.layout.height).toBe(44);
  }
});

test("a prominent action uses the accent foreground and a disabled one dims", () => {
  const prominent = resolvePartStyle(
    "actionLabel",
    { tokens, variant: "regular", size: "md", state: { ...state, prominent: true } },
    toolbarStyles,
    undefined,
  );
  expect(prominent.text.color).toBe(tokens.colors.accentForeground);
  expect(prominent.text.fontWeight).toBe("semibold");
  const disabled = resolvePartStyle(
    "action",
    { tokens, variant: "regular", size: "md", state: { ...state, disabled: true } },
    toolbarStyles,
    undefined,
  );
  expect(disabled.style.opacity).toBe(tokens.opacity.disabled);
  const subtitle = resolvePartStyle(
    "subtitle",
    { tokens, variant: "regular", size: "md", state },
    toolbarStyles,
    undefined,
  );
  expect(subtitle.text.color).toBe(tokens.colors.foreground);
});

test("prominent actions sharing a capsule use a readable foreground in both schemes", () => {
  for (const scheme of ["light", "dark"] as const) {
    const palette = defaultTokens[scheme];
    const context = {
      tokens: palette,
      variant: "solid" as const,
      size: "md" as const,
      state: { ...state, glass: false, prominent: true, grouped: true },
    };
    const action = resolvePartStyle("action", context, toolbarStyles, undefined);
    const label = resolvePartStyle("actionLabel", context, toolbarStyles, undefined);
    expect(action.text.color).toBe(palette.colors.foreground);
    expect(label.text.color).toBe(palette.colors.foreground);
    expect(label.text.fontWeight).toBe("semibold");
  }
});
