import { expect, test } from "bun:test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { androidGlyphName, androidGlyphNames } from "../src/native/icon/android-glyphs";

const iconDirectory = join(import.meta.dir, "../src/native/icon");
const glyphDirectory = join(iconDirectory, "glyphs");

test("every kit glyph has an SVG and an image entry, and no SVG is orphaned", () => {
  const files = readdirSync(glyphDirectory).filter((file) => file.endsWith(".svg"));
  expect(files.map((file) => file.slice(0, -4)).sort()).toEqual([...androidGlyphNames].sort());
  const images = readFileSync(join(iconDirectory, "glyphs.ts"), "utf8");
  for (const name of androidGlyphNames) {
    expect(existsSync(join(glyphDirectory, `${name}.svg`))).toBe(true);
    expect(images).toContain(`"./glyphs/${name}.svg"`);
  }
});

test("glyph SVGs stay on a 24 pt grid with one black ink the tint replaces", () => {
  for (const name of androidGlyphNames) {
    const svg = readFileSync(join(glyphDirectory, `${name}.svg`), "utf8");
    expect(svg).toContain('viewBox="0 0 24 24"');
    // Svg2Vector converts paths; other inks or CSS would not survive the tint.
    expect(svg).not.toMatch(/<(style|image|text|use|mask|clipPath)\b/);
    const colors = new Set([...svg.matchAll(/(?:fill|stroke)="(#[0-9a-fA-F]{6})"/g)].map((match) => match[1]));
    expect([...colors]).toEqual(["#000000"]);
  }
});

test("the kit's own affordances resolve to an Android glyph", () => {
  expect(androidGlyphName("chevron.right")).toBe("chevron-right");
  expect(androidGlyphName("chevron.left")).toBe("chevron-left");
  expect(androidGlyphName("chevron.down")).toBe("chevron-down");
  expect(androidGlyphName("checkmark")).toBe("checkmark");
  expect(androidGlyphName("xmark")).toBe("xmark");
  expect(androidGlyphName("xmark.circle.fill")).toBe("xmark-circle-fill");
  expect(androidGlyphName("magnifyingglass")).toBe("magnifyingglass");
  expect(androidGlyphName("ellipsis")).toBe("ellipsis");
  expect(androidGlyphName("arrow.up.right")).toBe("arrow-up-right");
  expect(androidGlyphName("delete.left")).toBe("delete-left");
  expect(androidGlyphName("info.circle.fill")).toBe("info-circle-fill");
  expect(androidGlyphName("checkmark.circle.fill")).toBe("checkmark-circle-fill");
  expect(androidGlyphName("exclamationmark.triangle.fill")).toBe("exclamationmark-triangle-fill");
  expect(androidGlyphName("exclamationmark.octagon.fill")).toBe("exclamationmark-octagon-fill");
  expect(androidGlyphName("tray")).toBe("tray");
});

test("aliases share a glyph and unknown symbols stay unmapped", () => {
  expect(androidGlyphName("chevron.forward")).toBe("chevron-right");
  expect(androidGlyphName("chevron.backward")).toBe("chevron-left");
  expect(androidGlyphName("xmark.circle")).toBe("xmark-circle-fill");
  expect(androidGlyphName("xmark.octagon")).toBe("exclamationmark-octagon-fill");
  expect(androidGlyphName("apple.logo")).toBeUndefined();
  expect(androidGlyphName("chevron-right")).toBe("chevron-right");
  expect(androidGlyphName("")).toBeUndefined();
});

test("every SF Symbol literal the kit draws by default has an Android glyph", () => {
  const sources = [
    "components/accordion/parts.tsx",
    "components/alert/primitive.ts",
    "components/alert/alert.tsx",
    "components/link-button/link-button.tsx",
    "components/list-row/parts.tsx",
    "components/search-field/search-field.tsx",
    "components/text-field/text-field.tsx",
    "components/toast/toast-context.ts",
    "components/close-button/close-button.tsx",
    "components/empty-state/empty-state.tsx",
  ].map((path) => readFileSync(join(import.meta.dir, "../src", path), "utf8"));
  const literals = new Set<string>();
  // Dotted SF names, plus the single-word symbols the kit uses.
  const pattern = /"((?:[a-z]+\.)+[a-z0-9]+|xmark|checkmark|magnifyingglass|tray|ellipsis)"/g;
  for (const source of sources) {
    for (const match of source.matchAll(pattern)) literals.add(match[1]!);
  }
  expect(literals.size).toBeGreaterThan(8);
  for (const symbol of literals) expect([symbol, androidGlyphName(symbol)]).not.toEqual([symbol, undefined]);
});
