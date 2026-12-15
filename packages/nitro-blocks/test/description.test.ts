import { expect, test } from "bun:test";
import { descriptionPrimitive } from "../src/components/description/primitive";
import { descriptionStyle } from "../src/native/editing/field-styles";
import { defaultTokens } from "../src/theme";

test("description resolves muted footnote text and exposes no controller commands", () => {
  const tokens = defaultTokens.light;
  const api = descriptionPrimitive.createApi();
  api.attach({});
  expect(api.current).toEqual({});
  expect(descriptionStyle({ tokens, state: { disabled: false } }).text).toEqual({
    ...tokens.text.footnote, color: tokens.colors.muted,
  });
});

test("a disabled description uses the disabled opacity token", () => {
  const tokens = defaultTokens.dark;
  expect(descriptionStyle({ tokens, state: { disabled: true } }).style?.opacity).toBe(tokens.opacity.disabled);
});
