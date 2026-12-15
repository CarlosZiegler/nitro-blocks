import { expect, test } from "bun:test";
import type { ActionSource } from "../src/core";
import { resolvePartStyle } from "../src/parts";
import { defaultTokens } from "../src/theme/tokens";
import { cardCastsShadow, cardMaterial, cardPrimitive, pressCard } from "../src/components/card/primitive";
import { cardStyles, pressableCardLayout } from "../src/components/card/styles";
import { withBoxShadow } from "../src/native/layout/box-shadow";

const light = defaultTokens.light;
const context = (variant: "default" | "outline" | "glass", disabled = false) => ({
  tokens: light,
  variant,
  size: "md" as const,
  state: { pressable: true, disabled },
});

test("card parts are the composed surface slots", () => {
  expect([...cardPrimitive.parts]).toEqual(["root", "header", "title", "description", "body", "footer"]);
});

test("a pressable card delivers one press with its source and refuses when disabled", () => {
  const sources: ActionSource[] = [];
  const onPress = (details: { source: ActionSource }) => {
    sources.push(details.source);
  };
  expect(pressCard({ pressable: true, disabled: false }, "agent", onPress)).toBe("accepted");
  expect(pressCard({ pressable: true, disabled: true }, "user", onPress)).toBe("disabled");
  expect(pressCard({ pressable: false, disabled: false }, "api", onPress)).toBe("unavailable");
  expect(pressCard({ pressable: true, disabled: false }, "api", (details) => details.preventDefault())).toBe(
    "refused",
  );
  expect(sources).toEqual(["agent"]);
});

test("only the glass variant draws material, and only the default card casts a shadow", () => {
  expect(cardMaterial("glass")).toBe("glass");
  expect(cardMaterial("default")).toBe("surface");
  expect(cardCastsShadow("default")).toBe(true);
  expect(cardCastsShadow("secondary")).toBe(false);
  expect(cardCastsShadow("glass")).toBe(false);
});

test("the native button keeps a 44 point target independent of root part styles", () => {
  expect(pressableCardLayout.minWidth).toBe(44);
  expect(pressableCardLayout.minHeight).toBe(44);
});

test("unsupported renderers omit both token shadows and explicit shadow overrides", () => {
  const base = { background: light.colors.surface };
  const fallback = light.shadow.surface;
  const override = { ...base, boxShadow: light.shadow.overlay };
  expect(withBoxShadow(base, false, fallback)).toBe(base);
  expect(withBoxShadow(override, false, fallback)).toEqual(base);
  expect(withBoxShadow(base, true, fallback)).toEqual({ ...base, boxShadow: fallback });
  expect(withBoxShadow(override, true, fallback)).toEqual(override);
});

test("card styles use the card radius, token fills and a border only for outline", () => {
  const root = resolvePartStyle("root", context("default"), cardStyles, undefined);
  expect(root.style.cornerRadius).toBe(light.radius.card);
  expect(root.style.background).toBe(light.colors.surface);
  expect(root.layout.borderWidth).toBeUndefined();
  expect(root.layout.minHeight).toBe(44);
  const outline = resolvePartStyle("root", context("outline"), cardStyles, undefined);
  expect(outline.layout.borderWidth).toBe(1);
  expect(outline.style.borderColor).toBe(light.colors.border);
  expect(outline.style.background).toBeUndefined();
  const glass = resolvePartStyle("root", context("glass"), cardStyles, undefined);
  expect(glass.style).not.toHaveProperty("background");
  expect(glass.style).not.toHaveProperty("borderColor");
});

test("a disabled card dims to the disabled opacity and styles overrides merge per part", () => {
  expect(resolvePartStyle("root", context("default", true), cardStyles, undefined).style.opacity).toBe(
    light.opacity.disabled,
  );
  const title = resolvePartStyle("title", context("default"), cardStyles, {
    title: ({ tokens }) => ({ text: { color: tokens.colors.accent } }),
  });
  expect(title.text.color).toBe(light.colors.accent);
  expect(title.text.fontSize).toBe(light.text.headline.fontSize);
});
