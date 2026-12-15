import { expect, test } from "bun:test";
import { resolvePartStyle } from "../src/parts";
import { defaultTokens } from "../src/theme";

test("part styling merges geometry, paint and token text at each native boundary", () => {
  const style = resolvePartStyle(
    "label",
    {
      tokens: defaultTokens.dark,
      variant: "primary",
      size: "md",
      state: { disabled: true },
    },
    {
      label: ({ tokens }) => ({
        layout: { minHeight: 48 },
        text: { color: tokens.colors.primary },
      }),
    },
    {
      label: ({ size, state }) => ({
        layout: { padding: size === "md" ? 8 : 4 },
        style: { opacity: state.disabled ? 0.6 : 1 },
      }),
    },
  );
  expect(style).toEqual({
    layout: { minHeight: 48, padding: 8 },
    style: { opacity: 0.6 },
    text: { color: defaultTokens.dark.colors.primary },
  });
});
