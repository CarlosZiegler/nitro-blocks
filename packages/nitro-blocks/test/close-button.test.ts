import { expect, test } from "bun:test";
import type { ActionSource } from "../src/core";
import { pressButton } from "../src/components/button/primitive";
import { closeButtonPrimitive } from "../src/components/close-button/primitive";
import {
  closeButtonMaterial,
  closeButtonStyles,
  closeGlyphSize,
  type CloseButtonVariant,
} from "../src/components/close-button/styles";
import { iconButtonPrimitive } from "../src/components/icon-button/primitive";
import { iconGlyphSize, type IconButtonSize } from "../src/components/icon-button/styles";
import { defaultTokens } from "../src/theme/tokens";

const tokens = defaultTokens.light;
const { colors } = tokens;
const context = (variant: CloseButtonVariant, size: IconButtonSize = "md", disabled = false) => ({
  tokens,
  variant,
  size,
  state: { disabled, busy: false, shape: "circle" as const },
});

test("a close button is an icon button preset with the same parts", () => {
  expect(closeButtonPrimitive.parts).toEqual(iconButtonPrimitive.parts);
});

test("it presses once per source through the shared button activation", () => {
  const api = closeButtonPrimitive.createApi();
  const sources: ActionSource[] = [];
  let state = { disabled: false, busy: false };
  api.attach({
    press: (source = "api") => pressButton(state, source, (details) => sources.push(details.source)),
  });
  expect(api.current?.press("user")).toBe("accepted");
  expect(api.current?.press("agent")).toBe("accepted");
  state = { disabled: true, busy: false };
  expect(api.current?.press("user")).toBe("disabled");
  expect(sources).toEqual(["user", "agent"]);
});

test("glass floats as glass with an opaque fallback; plain is a quiet filled circle", () => {
  expect(closeButtonMaterial(colors, "glass")).toEqual({ fallback: { background: colors.default } });
  expect(closeButtonMaterial(colors, "plain")).toBeUndefined();
  expect(closeButtonStyles.root?.(context("plain")).style?.background).toBe(colors.default);
  expect(closeButtonStyles.icon?.(context("plain")).text?.color).toBe(colors.muted);
  expect(closeButtonStyles.icon?.(context("glass")).text?.color).toBe(colors.foreground);
});

test("the xmark draws smaller than other glyphs at every size", () => {
  for (const size of ["sm", "md", "lg"] as const) {
    expect(closeButtonStyles.icon?.(context("glass", size)).text?.fontSize).toBe(closeGlyphSize[size]);
    expect(closeGlyphSize[size]).toBeLessThan(iconGlyphSize[size]);
    expect(closeButtonStyles.root?.(context("glass", size)).layout?.width).toBe(tokens.control[size]);
  }
  expect(closeButtonStyles.root?.(context("glass", "md", true)).style?.opacity).toBe(tokens.opacity.disabled);
});
