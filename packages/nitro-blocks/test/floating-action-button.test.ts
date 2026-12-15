import { expect, test } from "bun:test";
import type { ActionSource } from "../src/core";
import { createPressGate } from "../src/components/button/primitive";
import { floatingActionButtonPrimitive } from "../src/components/floating-action-button/primitive";
import {
  fabMaterial,
  fabMetrics,
  fabPalette,
  floatingActionButtonStyles,
  type FloatingActionButtonVariant,
} from "../src/components/floating-action-button/styles";
import { defaultTokens } from "../src/theme/tokens";

const tokens = defaultTokens.light;
const { colors } = tokens;
const context = (variant: FloatingActionButtonVariant, extended = false, busy = false) => ({
  tokens,
  variant,
  size: "md" as const,
  state: { disabled: false, busy, extended },
});

test("a floating action button names its parts", () => {
  expect(floatingActionButtonPrimitive.parts).toEqual(["root", "icon", "label", "busyIndicator"]);
});

test("it shares the button's press gate: one press at a time, any source", async () => {
  const gate = createPressGate(() => {});
  const sources: ActionSource[] = [];
  let finish: () => void = () => {};
  const create = (details: { source: ActionSource }) => {
    sources.push(details.source);
    return new Promise<void>((resolve) => {
      finish = resolve;
    });
  };
  const idle = { disabled: false, busy: false };
  expect(gate.press(idle, "user", create)).toBe("accepted");
  expect(gate.press(idle, "agent", create)).toBe("disabled");
  finish();
  await Promise.resolve();
  await Promise.resolve();
  expect(gate.press(idle, "agent", create)).toBe("accepted");
  expect(sources).toEqual(["user", "agent"]);
});

test("every size keeps the touch target and draws a circle or an extended capsule", () => {
  for (const size of ["sm", "md", "lg"] as const) {
    expect(fabMetrics[size].side).toBeGreaterThanOrEqual(44);
  }
  const circle = floatingActionButtonStyles.root?.(context("primary"));
  expect(circle?.layout).toMatchObject({ height: 56, minWidth: 56, paddingHorizontal: 0 });
  expect(circle?.style?.cornerRadius).toBe(28);
  const capsule = floatingActionButtonStyles.root?.(context("primary", true));
  expect(capsule?.layout?.paddingHorizontal).toBe(tokens.spacing.xl);
});

test("glass-prominent is accent glass with a solid accent fallback", () => {
  expect(fabMaterial(colors, "glass-prominent")).toEqual({
    tint: colors.accent,
    fallback: { background: colors.accent, borderColor: undefined },
  });
  expect(fabMaterial(colors, "glass")).toEqual({
    tint: undefined,
    fallback: { background: colors.overlay, borderColor: colors.border },
  });
  expect(fabMaterial(colors, "primary")).toBeUndefined();
  expect(fabPalette(colors, "glass-prominent").foreground).toBe(colors.accentForeground);
  expect(floatingActionButtonStyles.label?.(context("secondary", true)).text?.color).toBe(
    colors.accentSoftForeground,
  );
});

test("while busy the glyph hides under the spinner in the same box", () => {
  expect(floatingActionButtonStyles.icon?.(context("primary", false, true)).style?.opacity).toBe(0);
  expect(floatingActionButtonStyles.busyIndicator?.(context("primary")).layout?.position).toBe("absolute");
});
