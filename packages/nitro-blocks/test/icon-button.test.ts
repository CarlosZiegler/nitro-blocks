import { describe, expect, test } from "bun:test";
import type { ActionSource } from "../src/core";
import { pressButton } from "../src/components/button/primitive";
import { iconButtonPrimitive, type IconButtonState } from "../src/components/icon-button/primitive";
import {
  iconButtonMaterial,
  iconButtonStyles,
  iconGlyphSize,
  type IconButtonSize,
  type IconButtonVariant,
} from "../src/components/icon-button/styles";
import { defaultTokens } from "../src/theme/tokens";

test("an icon button names exactly its three parts", () => {
  expect(iconButtonPrimitive.parts).toEqual(["root", "icon", "busyIndicator"]);
});

test("an icon button shares the button's activation: one press per source, none while busy", () => {
  const api = iconButtonPrimitive.createApi();
  const sources: ActionSource[] = [];
  let state = { disabled: false, busy: false };
  const detach = api.attach({
    press: (source = "api") =>
      pressButton(state, source, (details) => sources.push(details.source)),
  });
  expect(api.current?.press("agent")).toBe("accepted");
  expect(api.current?.press()).toBe("accepted");
  state = { disabled: false, busy: true };
  expect(api.current?.press("user")).toBe("disabled");
  state = { disabled: true, busy: false };
  expect(api.current?.press("agent")).toBe("disabled");
  expect(sources).toEqual(["agent", "api"]);
  detach();
  expect(api.current).toBeUndefined();
});

describe("icon button styles", () => {
  const tokens = defaultTokens.light;
  const { colors } = tokens;
  const context = (
    variant: IconButtonVariant,
    size: IconButtonSize = "md",
    state: Partial<IconButtonState> = {},
  ) => ({ tokens, variant, size, state: { disabled: false, busy: false, shape: "circle" as const, ...state } });

  test("a circle by default, a rounded square on request, sized by the control heights", () => {
    for (const size of ["sm", "md", "lg"] as const) {
      const root = iconButtonStyles.root?.(context("tertiary", size));
      expect(root?.layout?.width).toBe(tokens.control[size]);
      expect(root?.layout?.height).toBe(tokens.control[size]);
      expect(root?.style?.cornerRadius).toBe(tokens.control[size] / 2);
    }
    const rounded = iconButtonStyles.root?.(context("tertiary", "lg", { shape: "rounded" }));
    expect(rounded?.style?.cornerRadius).toBe(tokens.radius.control);
  });

  test("variants share the button palette and only glass draws glass", () => {
    expect(iconButtonStyles.root?.(context("primary")).style?.background).toBe(colors.accent);
    expect(iconButtonStyles.root?.(context("danger")).style?.background).toBe(colors.danger);
    expect(iconButtonStyles.root?.(context("ghost")).style?.background).toBe("transparent");
    expect(iconButtonStyles.icon?.(context("danger")).text?.color).toBe(colors.dangerForeground);
    expect(iconButtonMaterial(colors, "glass")).toEqual({ fallback: { background: colors.default } });
    expect(iconButtonMaterial(colors, "tertiary")).toBeUndefined();
  });

  test("the glyph steps aside for the spinner and the control dims while disabled", () => {
    expect(iconButtonStyles.icon?.(context("tertiary", "md", { busy: true })).style?.opacity).toBe(0);
    expect(iconButtonStyles.icon?.(context("tertiary")).style?.opacity).toBe(1);
    expect(iconButtonStyles.icon?.(context("tertiary", "lg")).text?.fontSize).toBe(iconGlyphSize.lg);
    expect(iconButtonStyles.root?.(context("tertiary", "md", { disabled: true })).style?.opacity).toBe(
      tokens.opacity.disabled,
    );
  });
});
