import { expect, test } from "bun:test";
import { defaultTokens } from "../src/theme/tokens";
import { surfaceFill, surfacePrimitive, surfaceShadow } from "../src/components/surface/primitive";

test("surface has one part", () => {
  expect([...surfacePrimitive.parts]).toEqual(["root"]);
});

test("each variant maps to its surface token in both schemes", () => {
  for (const scheme of ["light", "dark"] as const) {
    const tokens = defaultTokens[scheme];
    expect(surfaceFill(tokens, "default")).toBe(tokens.colors.surface);
    expect(surfaceFill(tokens, "secondary")).toBe(tokens.colors.surfaceSecondary);
    expect(surfaceFill(tokens, "tertiary")).toBe(tokens.colors.surfaceTertiary);
  }
});

test("the shadow is the light surface shadow and nothing in dark mode", () => {
  expect(surfaceShadow(defaultTokens.light, true)).toEqual(defaultTokens.light.shadow.surface);
  expect(surfaceShadow(defaultTokens.light, false)).toBeUndefined();
  expect(surfaceShadow(defaultTokens.dark, true)).toBeUndefined();
});
