import { contrast } from "./contrast";
import { expect, test } from "bun:test";
import { defaultTokens } from "../src/theme";
import {
  badgeAnchorLayout,
  badgeSwatchFor,
  formatBadgeCount,
  resolveBadgePartStyle,
  resolveBadgeText,
  type BadgeIntent,
} from "../src/components/badge/primitive";

test("badge formats bounded counts and speaks full count by default", () => {
  expect(formatBadgeCount(0)).toBe("0");
  expect(formatBadgeCount(-5)).toBe("0");
  expect(formatBadgeCount(7.9)).toBe("7");
  expect(formatBadgeCount(99, 99)).toBe("99");
  expect(formatBadgeCount(120, 99)).toBe("99+");

  expect(resolveBadgeText({ count: 128, maxCount: 99 })).toEqual({
    displayLabel: "99+",
    spokenLabel: "128",
  });
  expect(resolveBadgeText({ count: -5 })).toEqual({
    displayLabel: "0",
    spokenLabel: "0",
  });
  expect(resolveBadgeText({ count: 120, maxCount: 99, accessibilityLabel: "120 unread messages" })).toEqual({
    displayLabel: "99+",
    spokenLabel: "120 unread messages",
  });
  expect(resolveBadgeText({ label: "Online" })).toEqual({
    displayLabel: "Online",
    spokenLabel: "Online",
  });
});

test("badge preserves intent fill and text color on partial style overrides", () => {
  const swatch = badgeSwatchFor("danger", "soft", defaultTokens.light);
  const context = {
    tokens: defaultTokens.light,
    variant: "soft" as const,
    size: "md" as const,
    state: {
      displayLabel: "Failed",
      spokenLabel: "Failed",
      count: undefined,
      hasDot: true,
      intent: "danger" as const,
    },
  };

  const paddedRoot = resolveBadgePartStyle("root", context, {
    root: () => ({ layout: { paddingHorizontal: 18 } }),
  });
  expect(paddedRoot.layout?.paddingHorizontal).toBe(18);
  expect(paddedRoot.style?.background).toBe(swatch.bg);

  const recoloredRoot = resolveBadgePartStyle("root", context, {
    root: () => ({ style: { background: "#000000" } }),
  });
  expect(recoloredRoot.style?.background).toBe("#000000");

  const resizedLabel = resolveBadgePartStyle("label", context, {
    label: () => ({ text: { fontSize: 15 } }),
  });
  expect(resizedLabel.text?.fontSize).toBe(15);
  expect(resizedLabel.text?.color).toBe(swatch.fg);
});

test("badge swatches differ between light and dark for every intent", () => {
  const intents: readonly BadgeIntent[] = ["default", "accent", "success", "warning", "danger"];
  for (const intent of intents) {
    const light = badgeSwatchFor(intent, "soft", defaultTokens.light);
    const dark = badgeSwatchFor(intent, "soft", defaultTokens.dark);
    expect(light.bg).toBeTruthy();
    expect(light.fg).toBeTruthy();
    expect(light.dot).toBeTruthy();
    expect(dark.bg).toBeTruthy();
    expect(dark.fg).not.toBe(light.fg);
    expect(badgeSwatchFor(intent, "outline", defaultTokens.light).border).toBeTruthy();
    expect(badgeSwatchFor(intent, "solid", defaultTokens.light).fg).toBeTruthy();
  }
});


test("outline badges keep the intent border and a foreground that clears small text", () => {
  const intents = ["accent", "success", "warning", "danger"] as const;
  for (const scheme of ["light", "dark"] as const) {
    const tokens = defaultTokens[scheme];
    for (const intent of intents) {
      const swatch = badgeSwatchFor(intent, "outline", tokens);
      expect(swatch.border).toBe(tokens.colors[intent]);
      expect(swatch.fg).toBe(tokens.colors[`${intent}SoftForeground`]);
      expect(swatch.fg).not.toBe(tokens.colors[intent]);
      expect(contrast(swatch.fg, tokens.colors.background)).toBeGreaterThanOrEqual(4.5);
    }
  }
});

test("badge anchor insets the badge on the requested corner", () => {
  expect(badgeAnchorLayout("top-end")).toEqual({ position: "absolute", top: -4, right: -4 });
  expect(badgeAnchorLayout("bottom-start").left).toBe(-4);
  expect(badgeAnchorLayout("bottom-start").bottom).toBe(-4);
});
