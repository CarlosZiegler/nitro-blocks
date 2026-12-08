import type { FontAsset } from "nitro-ui-renderer";
import { resolvePartStyle, type PartStyles } from "../src/parts";
import { hostFontSize, hostLineHeight, readTextScale, withTextScale } from "../src/theme/dynamic-type";
import { contrast } from "./contrast";
import { fieldChrome } from "../src/native/editing/field-styles";
import { chatStyles } from "../src/components/chat/styles";
import { dataTableStyles } from "../src/components/data-table/styles";
import { nativeLabelStyle } from "../src/theme/type-style";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  darkColors,
  defaultTokens,
  lightColors,
  resolveThemeTokens,
  type ColorTokens,
} from "../src/theme/tokens";
import { expect, test } from "bun:test";
import {
  createTheme,
  createTokens,
  textStyle,
  type ThemeOptions,
  themes,
  motionCurve,
  reducedMotionFor,
  resolveMaterial,
  resolveMotionTokens,
  resolveReducedMotion,
  resolveReducedTransparency,
} from "../src/theme";

test("reduced transparency applies when either the system or the app requests it", () => {
  expect(resolveReducedTransparency(true, false)).toBe(true);
  expect(resolveReducedTransparency(false, true)).toBe(true);
  expect(resolveReducedTransparency(true, true)).toBe(true);
  expect(resolveReducedTransparency(false, false)).toBe(false);
});

test("reduced motion applies when either the system or the app requests it", () => {
  expect(resolveReducedMotion(true, false)).toBe(true);
  expect(resolveReducedMotion(false, true)).toBe(true);
  expect(resolveReducedMotion(false, false)).toBe(false);
});

test("a component can only ask for more motion reduction than the theme", () => {
  expect(reducedMotionFor({ reducedMotion: true }, false)).toBe(true);
  expect(reducedMotionFor({ reducedMotion: true })).toBe(true);
  expect(reducedMotionFor({ reducedMotion: false }, true)).toBe(true);
  expect(reducedMotionFor({ reducedMotion: false }, false)).toBe(false);
  expect(reducedMotionFor({ reducedMotion: false })).toBe(false);
});

test.each([
  [true, false, true, "glass"],
  [true, true, true, "opaque"],
  [true, false, false, "opaque"],
  [true, true, false, "opaque"],
  [false, false, true, "opaque"],
  [false, true, true, "opaque"],
  [false, false, false, "opaque"],
  [false, true, false, "opaque"],
] as const)(
  "glass requested: %s, reduced transparency: %s, glass supported: %s draws %s",
  (glass, reducedTransparency, supported, material) => {
    expect(resolveMaterial(glass, reducedTransparency, supported)).toBe(material);
  },
);

test.each(["light", "dark"] as const)(
  "Slate %s text and control boundaries meet their contrast targets",
  (scheme) => {
    const c = defaultTokens[scheme].colors;
    const check = (ink: keyof ColorTokens, fill: keyof ColorTokens, minimum: number) =>
      expect(contrast(c[ink], c[fill]), `${scheme} ${ink} on ${fill}`).toBeGreaterThanOrEqual(
        minimum,
      );
    const surfaces = [
      "surface",
      "background",
      "surfaceSecondary",
      "surfaceTertiary",
      "overlay",
      "default",
      "fieldBackground",
    ] as const;
    for (const surface of surfaces) {
      for (const ink of [
        "foreground",
        "muted",
        "link",
        "fieldPlaceholder",
        "accent",
        "success",
        "warning",
        "danger",
      ] as const)
        check(ink, surface, 4.5);
      for (const edge of ["border", "fieldBorder", "separator", "focus"] as const)
        check(edge, surface, 3);
    }
    for (const intent of ["accent", "success", "warning", "danger"] as const) {
      check(`${intent}Foreground`, intent, 4.5);
      check(`${intent}SoftForeground`, `${intent}Soft`, 4.5);
    }
    check("fieldForeground", "fieldBackground", 4.5);
    check("defaultForeground", "default", 4.5);
    check("surfaceForeground", "surface", 4.5);
    check("overlayForeground", "overlay", 4.5);
  },
);

test("Slate is the default and Ember retains its original colors and shadows", () => {
  expect(defaultTokens).toBe(themes.slate);
  expect(themes.ember.light.colors.accent).toBe("#CC4A0F");
  expect(themes.ember.dark.colors.accent).toBe("#FF7A33");
  expect(themes.ember.light.shadow.surface[0]?.color).toBe("#2A1D1714");
});

test("TOKENS.md lists every Slate color token with its current light and dark value", () => {
  const markdown = readFileSync(join(import.meta.dir, "..", "TOKENS.md"), "utf8");
  const rows = [...markdown.matchAll(/^\| `(\w+)` \| `(#[0-9A-F]+)` \| `(#[0-9A-F]+)` \|$/gm)].map(
    ([, name, light, dark]) => [name, light, dark],
  );
  expect(rows).toEqual(
    Object.keys(lightColors).map((name) => [
      name,
      lightColors[name as keyof ColorTokens],
      darkColors[name as keyof ColorTokens],
    ]),
  );
});

test("a theme written before the motion intents gets them from its own scale", () => {
  const { motion } = defaultTokens.light;
  const legacy = {
    duration: { instant: 0, fast: 0.2, normal: 0.3, slow: 0.5 },
    spring: motion.spring,
    pressedScale: 0.95,
    pressedOpacity: 0.6,
  };
  const resolved = resolveMotionTokens(legacy);
  expect(resolved.duration).toMatchObject({ fast: 0.2, stateChange: 0.2, exit: 0.2, enter: 0.3, disclosure: 0.3 });
  expect(resolved.duration).toMatchObject({ pressIn: 0.08, valueChange: 0.22, stagger: 0.04, shimmerCycle: 1.15 });
  expect(resolved.easing).toEqual({ enter: "easeOut", exit: "easeIn", change: "easeInOut", loop: "linear" });
  expect(resolved.highlightOpacity).toBe(0.12);
  expect(resolved.enterOffset).toBe(8);
  expect(resolveMotionTokens({ ...legacy, duration: { ...legacy.duration, exit: 0.1 } }).duration.exit).toBe(0.1);
});

test("the built-in themes carry the motion intents and one pressed opacity", () => {
  for (const theme of [themes.slate, themes.ember]) {
    for (const tokens of [theme.light, theme.dark]) {
      expect(resolveMotionTokens(tokens.motion)).toEqual(tokens.motion);
      expect(tokens.opacity.pressed).toBe(tokens.motion.pressedOpacity);
      expect(tokens.motion.duration).toMatchObject({
        pressIn: 0.08,
        stateChange: 0.15,
        exit: 0.15,
        enter: 0.25,
        disclosure: 0.25,
        valueChange: 0.22,
        stagger: 0.04,
        shimmerCycle: 1.15,
      });
    }
  }
});

test("easing tokens map to NitroUI's animation curves", () => {
  expect(motionCurve("linear")).toBe(0);
  expect(motionCurve("easeIn")).toBe(1);
  expect(motionCurve("easeOut")).toBe(2);
  expect(motionCurve("easeInOut")).toBe(3);
});

test.each(["light", "dark"] as const)("Slate %s chart marks keep 3:1 on surfaces", (scheme) => {
  const { chart, colors } = defaultTokens[scheme];
  for (const ink of [...chart.series, chart.positive, chart.negative]) {
    for (const fill of [colors.surface, colors.background]) {
      expect(contrast(ink, fill), `${scheme} ${ink} on ${fill}`).toBeGreaterThanOrEqual(3);
    }
  }
});

test("themes without chart colors get them from their intents, and a brand accent leads the series", () => {
  const { chart: _chart, ...legacy } = defaultTokens.light;
  const resolved = resolveThemeTokens(legacy);
  expect(resolved.chart.series[0]).toBe(legacy.colors.accent);
  expect(resolved.motion.duration.reveal).toBe(0.9);
  const brand = createTokens({ light: { accent: "#123456" } });
  expect(brand.light.chart.series[0]).toBe("#123456");
  expect(brand.light.chart.series[1]).toBe(defaultTokens.light.chart.series[1]);
});

test("deep overrides extend a preset without changing it, with scheme overrides last", () => {
  const base = themes.fintech;
  const brand = createTheme({
    base,
    text: { body: { fontSize: 18, lineHeight: 25 } },
    spacing: { gutter: 22 },
    motion: { spring: { snappy: { dampingRatio: 0.96 } } },
    radius: { field: 14 },
    shadow: { overlay: [{ offsetX: 0, offsetY: 4, blurRadius: 16, color: "#22442240" }] },
    schemes: {
      dark: {
        colors: { accent: "#EEFF99" },
        text: { body: { fontWeight: "medium" } },
        chart: { grid: "#283831" },
      },
    },
  });
  expect(brand.light.text.body).toEqual({ ...base.light.text.body, fontSize: 18, lineHeight: 25 });
  expect(brand.dark.text.body).toEqual({ fontSize: 18, lineHeight: 25, fontWeight: "medium" });
  expect(brand.dark.motion.spring.snappy).toEqual({ duration: 0.24, dampingRatio: 0.96 });
  expect(brand.light.motion.spring.smooth).toBe(base.light.motion.spring.smooth);
  expect(brand.dark.colors.primary).toBe("#EEFF99");
  expect(brand.dark.chart.series[0]).toBe("#EEFF99");
  expect(brand.dark.chart.grid).toBe("#283831");
  expect(brand.light.chart.grid).toBe(base.light.chart.grid);
  expect(brand.dark.shadow.overlay).toEqual([{ offsetX: 0, offsetY: 4, blurRadius: 16, color: "#22442240" }]);
  expect(brand.dark.materials.glass).toBe(false);
  expect(brand.dark.spacing.gutter).toBe(22);
  expect(brand.light.radius.field).toBe(14);
  expect(base.dark.text.body.fontSize).not.toBe(18);
  expect(base.dark.colors.primary).not.toBe("#EEFF99");
});

test("derives semantic chart colors when their palette roles change", () => {
  const theme = createTheme({
    light: { success: "#186634", danger: "#931B35", surfaceTertiary: "#D7EBE1", default: "#C3D8CE" },
    dark: { muted: "#99BBAA" },
    chart: { negative: "#FF6677" },
  });
  expect(theme.light.chart).toMatchObject({
    positive: "#186634", negative: "#FF6677", grid: "#D7EBE1", track: "#C3D8CE",
  });
  expect(theme.dark.chart).toMatchObject({ axis: "#99BBAA", crosshair: "#99BBAA" });
});

test("replaces explicit chart palettes and shadow arrays as units", () => {
  const series = ["#AA0000", "#00AA00", "#0000AA", "#AACC00", "#00CCAA", "#CC00AA"] as const;
  const brand = createTheme({ light: { accent: "#006600" }, chart: { series }, shadow: { overlay: [] } });
  expect(brand.light.chart.series).toEqual(series);
  expect(brand.dark.chart.series).toEqual(series);
  expect(brand.dark.shadow.overlay).toEqual([]);
});

test("applies density once and gives explicit metrics precedence", () => {
  const dense = createTheme({ density: "compact", spacing: { gutter: 22 } });
  const derived = createTheme({ base: dense });
  expect(dense.light.spacing.lg).toBe(13);
  expect(dense.light.spacing.xxs).toBe(1.5);
  expect(dense.light.control.md).toBeLessThan(defaultTokens.light.control.md);
  expect(derived.light.spacing).toEqual(dense.light.spacing);
  expect(derived.light.spacing.gutter).toBe(22);
  expect(derived.light.control).toEqual(dense.light.control);
});

test("compact editor defaults retain the iOS touch target", () => {
  const size = "sm";
  const variant = "outline";
  const state = { disabled: false, invalid: false, focused: false };
  expect(fieldChrome({ tokens: themes.fintech.light, variant, size, state }).layout?.minHeight).toBe(44);
});

test("resolves family, variant, size and instance styles in that order", () => {
  const tokens = createTheme({
    components: {
      button: {
        parts: { root: { layout: { paddingHorizontal: 20 }, style: { background: "#335544" } } },
        variants: { primary: { root: { layout: { paddingHorizontal: 24 }, style: { cornerRadius: 8 } } } },
        sizes: { lg: { root: { layout: { paddingHorizontal: 28 } } } },
      },
    },
  }).light;
  const context = { tokens, variant: "primary" as const, size: "lg" as const, state: {} };
  const styles: PartStyles<"root", "primary", "lg", object> = {
    root: () => ({ style: { cornerRadius: 6 } }),
  };
  expect(resolvePartStyle("root", context, undefined, styles, "button")).toMatchObject({
    layout: { paddingHorizontal: 28 },
    style: { background: "#335544", cornerRadius: 6 },
  });
  expect(resolvePartStyle("root", { ...context, variant: "ghost" }, undefined, undefined, "button"))
    .toMatchObject({ style: { background: "#335544" } });
});

test("scales a themed part's role and preserves its semantic color", () => {
  const theme = createTheme({
    components: { button: { parts: { label: { text: { variant: "headline", fontSize: 20 } } } } },
  });
  const tokens = withTextScale(theme.light, readTextScale((role) => role === "headline" ? 1.5 : 1.2));
  const result = resolvePartStyle(
    "label", { tokens, variant: "primary", size: "md", state: {} },
    { label: () => ({ text: { color: "#FFFFFF" } }) },
    undefined, "button",
  );
  expect(result.text).toMatchObject({ fontSize: 30, lineHeight: 33, color: "#FFFFFF" });
  expect(hostFontSize(result.text)).toBeCloseTo(25);
  expect(hostLineHeight(result.text)).toBeCloseTo(27.5);
});

test("layers chat and table theme defaults over message and row state", () => {
  const { light: tokens } = createTheme({
    components: {
      chat: {
        parts: { text: { text: { variant: "headline" } } },
        sizes: { md: { text: { text: { fontSize: 24 } } } },
      },
      dataTable: {
        parts: { row: { style: { background: "#ddeeff" } } },
        variants: { striped: { row: { style: { background: "#bbccdd" } } } },
        sizes: { compact: { cellText: { text: { variant: "caption1" } } } },
      },
    },
  });
  const message = {
    tokens, variant: "default", size: "md",
    state: { own: true, failed: true, groupStart: true, groupEnd: true, canSend: true, disabled: false },
  } as const;
  expect(resolvePartStyle("text", message, chatStyles, undefined, "chat").text).toMatchObject({
    fontSize: 24,
    lineHeight: tokens.text.headline.lineHeight,
    color: tokens.colors.dangerSoftForeground,
  });

  const row = {
    tokens, variant: "striped", size: "compact",
    state: { density: "compact", selected: true, cards: false, sticky: true, align: "end", odd: true, disabled: false },
  } as const;
  expect(resolvePartStyle("row", row, dataTableStyles, undefined, "dataTable").style?.background).toBe("#bbccdd");
  expect(resolvePartStyle("cellText", row, dataTableStyles, undefined, "dataTable").text).toMatchObject({
    fontSize: tokens.text.caption1.fontSize,
    textAlign: "end",
  });
});

test("chooses exact role faces and falls back by weight within a family", () => {
  const regular = "body-regular" as FontAsset;
  const bold = "body-bold" as FontAsset;
  const heading = "heading-regular" as FontAsset;
  const theme = createTheme({
    fontFamilies: { body: { regular, bold, medium: null }, heading: { regular: heading } },
    text: { footnote: { font: bold } },
  });
  expect(textStyle(theme.dark, "body").font).toBe(regular);
  expect(textStyle(theme.dark, "body", undefined, "bold").font).toBe(bold);
  expect(textStyle(theme.dark, "body", undefined, "medium").font).toBeUndefined();
  expect(textStyle(theme.dark, "body", undefined, "semibold").font).toBe(bold);
  expect(textStyle(theme.dark, "title2").font).toBe(heading);
  expect(textStyle(theme.dark, "footnote").font).toBe(bold);
});

test("an overridden font size preserves the role's line-height ratio by default", () => {
  expect(createTheme({ text: { body: { fontSize: 34 } } }).light.text.body.lineHeight).toBe(44);
});

test("native Android buttons keep their weight unless the theme overrides it", () => {
  expect(nativeLabelStyle(defaultTokens.light, "body", "android").fontWeight).toBeUndefined();
  expect(nativeLabelStyle(defaultTokens.light, "body", "ios").fontWeight).toBe("regular");
  const theme = createTheme({ text: { body: { fontWeight: "bold" } } });
  expect(nativeLabelStyle(theme.light, "body", "android").fontWeight).toBe("bold");
});

test("invalid design tokens identify their path in Debug", () => {
  expect(() => createTheme({ spacing: { md: -1 } })).toThrow("options.spacing.md");
  expect(() => createTheme({ schemes: { dark: { motion: { spring: { snappy: { duration: NaN } } } } } }))
    .toThrow("schemes.dark.motion.spring.snappy.duration");
  expect(() => createTheme({ text: { body: { fontSize: 30, lineHeight: 20 } } })).toThrow("light.text.body.lineHeight");
  expect(() => createTheme({ chart: { series: ["#FFF"] } } as unknown as ThemeOptions))
    .toThrow("options.chart.series");
  expect(() => createTheme({ components: { button: { parts: { label: { text: { fontSize: 0 } } } } } }))
    .toThrow("options.components.button.parts.label.text.fontSize");
  expect(() => createTheme({ components: { button: { parts: { root: { style: { background: "paint" } } } } } }))
    .toThrow("options.components.button.parts.root.style.background");
});

test.each(["fintech", "editorial"] as const)("the %s preset keeps usable accent pairs in both schemes", (preset) => {
  for (const { colors, chart } of [themes[preset].light, themes[preset].dark]) {
    expect(contrast(colors.accentForeground, colors.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.accentSoftForeground, colors.accentSoft)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.foreground, colors.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(chart.series[0], colors.surface)).toBeGreaterThanOrEqual(3);
  }
});
