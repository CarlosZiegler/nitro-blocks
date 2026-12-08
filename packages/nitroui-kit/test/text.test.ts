import { expect, test } from "bun:test";
import { defaultTokens } from "../src/theme/tokens";
import { resolveTextProps, textPrimitive } from "../src/components/text/primitive";

const state = { color: "foreground", weight: undefined, align: undefined, numberOfLines: undefined } as const;

test("text has one part", () => {
  expect([...textPrimitive.parts]).toEqual(["root"]);
});

test("each variant takes its step of the type scale", () => {
  const tokens = defaultTokens.light;
  for (const variant of ["largeTitle", "title1", "headline", "body", "footnote", "caption2"] as const) {
    const props = resolveTextProps(tokens, variant, state);
    expect(props.fontSize).toBe(tokens.text[variant].fontSize);
    expect(props.lineHeight).toBe(tokens.text[variant].lineHeight);
    expect(props.fontWeight).toBe(tokens.text[variant].fontWeight);
  }
});

test("colors are semantic tokens and follow the scheme", () => {
  for (const color of ["foreground", "muted", "accent", "success", "warning", "danger"] as const) {
    expect(resolveTextProps(defaultTokens.light, "body", { ...state, color }).color).toBe(
      defaultTokens.light.colors[color],
    );
    expect(resolveTextProps(defaultTokens.dark, "body", { ...state, color }).color).toBe(
      defaultTokens.dark.colors[color],
    );
  }
  expect(defaultTokens.light.colors.foreground).not.toBe(defaultTokens.dark.colors.foreground);
});

test("weight, alignment and line limit override the variant", () => {
  const props = resolveTextProps(defaultTokens.light, "body", {
    color: "muted",
    weight: "bold",
    align: "center",
    numberOfLines: 2,
  });
  expect(props.fontWeight).toBe("bold");
  expect(props.textAlign).toBe("center");
  expect(props.numberOfLines).toBe(2);
});
