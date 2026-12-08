// Checks every component demo against `src/demos/CONVENTIONS.md`: each page has an intro, and its
// sections use the shared headings in the shared order. Run with `node --test scripts/`.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "demos");

/** Shared headings and their rank. Feature sections (any other heading) rank between 4 and 6. */
const ranks = new Map([
  ["Example", 1],
  ["Variants", 2],
  ["Sizes", 3],
  ["Composition", 4],
  ["States", 6],
  ["Liquid Glass", 7],
  ["Accessibility & i18n", 8],
  ["Controlled", 9],
  ["Controller", 10],
]);
const featureRank = 5;

/** Headings that name a shared section in other words. */
const aliases = new Map([
  ["Glass", "Liquid Glass"],
  ["Material", "Liquid Glass"],
  ["Overview", "Example"],
  ["Basic", "Example"],
  ["Disabled", "States"],
  ["Loading and errors", "States"],
  ["Sizes and shapes", "Sizes"],
  ["Right to left", "Accessibility & i18n"],
]);

/** Every `key: "value"` string literal of a file, first one wins. */
function literals(source) {
  const strings = new Map();
  for (const m of source.matchAll(/^\s+"?([\w.-]+)"?:\s*"((?:[^"\\]|\\.)*)",?$/gm)) {
    if (!strings.has(m[1])) strings.set(m[1], m[2]);
  }
  return strings;
}

const catalog = readFileSync(join(root, "../i18n.ts"), "utf8");

/** English literals of the catalogs a demo imports from ../i18n (`export const x = { en: block, … }`). */
function catalogLiterals(source) {
  const imported = source.match(/import \{([^}]*)\} from "\.\.\/i18n"/)?.[1] ?? "";
  const strings = new Map();
  for (const name of imported.split(",").map((part) => part.trim()).filter(Boolean)) {
    const english = catalog.match(new RegExp(`export const ${name}\\b[^=]*= \\{\\s*en: (\\w+)`))?.[1];
    const block = english && catalog.match(new RegExp(`const ${english}\\b[^=]*= \\{[\\s\\S]*?\\n\\};`))?.[0];
    for (const [key, value] of literals(block ?? "")) if (!strings.has(key)) strings.set(key, value);
  }
  return strings;
}

/** The section headings of a demo, in source order. */
function headings(source) {
  const strings = new Map([...catalogLiterals(source), ...literals(source)]);
  return [...source.matchAll(/<DemoSection\b([^>]*?)\btitle=(?:\{(\w+)\.(\w+)\}|"([^"]*)"|\{"([^"]*)"\})/gs)].map((m) => {
    if (m[4] !== undefined) return m[4];
    if (m[5] !== undefined) return m[5];
    const value = strings.get(m[3]);
    assert.ok(value !== undefined, `heading {${m[2]}.${m[3]}} is not a string literal in this file`);
    return value;
  });
}

const whenToUse = new Set(
  readdirSync(join(root, "intros"))
    .filter((file) => file.endsWith(".ts") && file !== "index.ts")
    .flatMap((file) =>
      [...readFileSync(join(root, "intros", file), "utf8").matchAll(/^\s+"?([\w-]+)"?: "Use it/gm)].map((m) => m[1]),
    ),
);

for (const file of readdirSync(root).filter((file) => file.endsWith(".tsx"))) {
  const slug = file.slice(0, -4);
  test(`${slug}: intro and section order follow CONVENTIONS.md`, () => {
    const source = readFileSync(join(root, file), "utf8");
    assert.ok(whenToUse.has(slug), `add a "Use it …" line for "${slug}" to demos/intros/`);
    if (!source.includes("<DemoPage")) {
      const intro = source.indexOf("<DemoIntro");
      const firstSection = source.indexOf("<DemoSection");
      assert.ok(intro >= 0 && intro < firstSection, "a demo that owns its scroll renders <DemoIntro /> before its sections");
    }
    const titles = headings(source);
    assert.equal(titles[0], "Example", `the first section is "Example", got "${titles[0]}"`);
    let previous = 0;
    for (const title of titles) {
      const alias = aliases.get(title);
      assert.equal(alias, undefined, `rename "${title}" to "${alias}"`);
      const rank = ranks.get(title) ?? featureRank;
      assert.ok(rank >= previous, `"${title}" is out of order in: ${titles.join(" → ")}`);
      previous = rank;
    }
  });
}
