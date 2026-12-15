import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { resolvePartStyle, type PartStyles } from "../src/parts";
import {
  hostFontSize,
  hostThemeFontSize,
  readTextScale,
  scaleTextTokens,
  textScaleRoles,
  unitTextScale,
  unscaledFontSize,
  withTextScale,
} from "../src/theme/dynamic-type";
import { defaultTokens } from "../src/theme/tokens";

const tokens = defaultTokens.light;

test("the default text size keeps the same tokens", () => {
  expect(readTextScale(() => 1)).toBe(unitTextScale);
  expect(readTextScale(() => Number.NaN)).toBe(unitTextScale);
  expect(readTextScale(() => undefined as unknown as number)).toBe(unitTextScale);
  expect(withTextScale(tokens, unitTextScale)).toBe(tokens);
  expect(scaleTextTokens(tokens.text, unitTextScale)).toBe(tokens.text);
});

test("each role scales its font size and line height by its own factor", () => {
  // Accessibility sizes grow body text far more than titles, as iOS does.
  const factors = readTextScale((role) => (role === "largeTitle" ? 1.3 : role === "body" ? 3.12 : 2));
  const text = scaleTextTokens(tokens.text, factors);
  expect(text.body).toEqual({ ...tokens.text.body, fontSize: 53, lineHeight: Math.ceil(22 * 3.12) });
  expect(text.largeTitle.fontSize).toBe(44); // 34 × 1.3 = 44.2, rounded to half points
  expect(text.largeTitle.lineHeight).toBe(Math.ceil(41 * 1.3));
  for (const role of textScaleRoles) {
    expect(text[role].lineHeight).toBeGreaterThanOrEqual(text[role].fontSize);
    expect(text[role].fontWeight).toBe(tokens.text[role].fontWeight);
  }
  const themed = withTextScale(tokens, factors);
  expect(themed.text).toEqual(text);
  expect(themed.colors).toBe(tokens.colors);
});

test("hosts that scale with UIFontMetrics receive the unscaled size", () => {
  const factors = readTextScale((role) => (role === "body" ? 1.25 : 1.2));
  const scaled = scaleTextTokens(tokens.text, factors).body.fontSize;
  expect(unscaledFontSize(scaled, factors)).toBeCloseTo(tokens.text.body.fontSize, 0);
  expect(unscaledFontSize(17, unitTextScale)).toBe(17);
});

test("native fontSize setters pass the size through and every host site picks it with hostFontSize", () => {
  const setters = [
    "native/editing/text-editor.ts",
    "native/editing/text-area-editor.ts",
    "native/editing/secure-editor.ts",
    "native/selection/segmented-control-host.ts",
    "components/menu/native-menu.ts",
    "components/date-picker/native-date-picker.ts",
    "components/select/native-select.ts",
  ];
  for (const path of setters) {
    const source = readFileSync(join(import.meta.dir, "../src", path), "utf8");
    expect([path, /view\.fontSize = value( \?\? 17)?;/.test(source)]).toEqual([path, true]);
  }
  const sites = [
    "native/editing/line-editor.tsx",
    "components/text-area/text-area.tsx",
    "components/secure-field/secure-field.tsx",
    "components/select/select.tsx",
    "components/date-picker/date-picker.tsx",
    "components/menu/menu.tsx",
    "components/segmented-control/segmented-control.tsx",
    "components/radio-group/radio-group.tsx",
  ];
  for (const path of sites) {
    const source = readFileSync(join(import.meta.dir, "../src", path), "utf8");
    expect([path, /fontSize(=\{|:\s*)\s*hostFontSize\(/.test(source)]).toEqual([path, true]);
  }
});

describe("the size a self-scaling native host receives", () => {
  // Body grows by 1.25 and the other roles by 1.2, as at a larger text size.
  const factors = readTextScale((role) => (role === "body" ? 1.25 : 1.2));
  const scaled = withTextScale(tokens, factors);
  type State = Record<string, never>;
  const context = { tokens: scaled, variant: "default", size: "md", state: {} as State };
  const defaults: PartStyles<"editor", "default", "md", State> = {
    editor: ({ tokens }) => ({ text: { fontSize: tokens.text.body.fontSize } }),
  };
  const resolve = (styles?: PartStyles<"editor", "default", "md", State>) =>
    resolvePartStyle("editor", context, defaults, styles).text;

  test("a theme size comes back at the default size, so the host scales it once", () => {
    const text = resolve();
    expect(text.fontSize).toBe(scaled.text.body.fontSize);
    expect(hostFontSize(text)).toBeCloseTo(scaled.text.body.fontSize / 1.25);
  });

  test("a theme size an override reads from another role is treated as a theme size", () => {
    const text = resolve({ editor: ({ tokens }) => ({ text: { fontSize: tokens.text.title3.fontSize } }) });
    expect(hostFontSize(text)).toBeCloseTo(scaled.text.title3.fontSize / 1.25);
  });

  test("an explicit size goes to the host as written, so Dynamic Type still scales it", () => {
    const text = resolve({ editor: () => ({ text: { fontSize: 17 } }) });
    expect(text.fontSize).toBe(17);
    expect(hostFontSize(text)).toBe(17);
  });

  test("at the default text size nothing is removed", () => {
    const text = resolvePartStyle("editor", { ...context, tokens }, defaults, undefined).text;
    expect(hostFontSize(text)).toBe(tokens.text.body.fontSize);
    expect(hostFontSize(resolvePartStyle("editor", { ...context, tokens }, defaults, { editor: () => ({ text: { fontSize: 20 } }) }).text)).toBe(20);
  });

  test("the first style that sets a size wins, and a size read from tokens unscales directly", () => {
    expect(hostFontSize(undefined, { color: "#000" }, resolve())).toBeCloseTo(scaled.text.body.fontSize / 1.25);
    expect(hostFontSize({}, undefined)).toBeUndefined();
    expect(hostThemeFontSize(scaled, scaled.text.footnote.fontSize)).toBeCloseTo(scaled.text.footnote.fontSize / 1.25);
    expect(hostThemeFontSize(tokens, 13)).toBe(13);
  });
});
