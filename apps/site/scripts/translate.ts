import { catalog } from "../src/data/catalog";
import type { Language } from "../src/lib/languages";

const brands = new Set(["Nitro Blocks", "HeroUI Native", "gluestack-ui", "Expo UI", "Liquid Glass"]);
const familyNames = new Set(catalog.map((entry) => entry.name));
const familyLinks = new Map(
  catalog.map((entry) => ["[" + entry.name + "](/docs/components/" + entry.slug + "/)", entry]),
);

// Format references from their canonical exports and localized family descriptions.
// This also keeps link destinations identical when languages inflect component names.
export function translator(lang: Language, words: Record<string, string>, terms: Set<string>) {
  return function translate(text: string, coverage = false): string {
    terms.add(text);
    if (
      lang === "en" ||
      brands.has(text) ||
      (text.includes(", ") && text.split(", ").every((name) => familyNames.has(name))) ||
      text.startsWith("✓") ||
      /^[\s,./:·()]*$/.test(text.replace(/`[^`]*`/g, ""))
    )
      return text;
    const link = text.match(/^(\[[^\]]+\]\([^)]*\))(?: — (.+))?$/);
    if (link) {
      const family = familyLinks.get(link[1]);
      if (family && !coverage && (!link[2] || link[2] === family.summary))
        return link[1] + (link[2] ? " — " + (words[link[2]] ?? link[2]) : "");
      const brand = link[1].slice(1, link[1].indexOf("]"));
      if (brands.has(brand)) return text;
    }
    const partial = text.match(/^\[Partial\](\(#[^)]*\))(.*)$/);
    if (partial) return "[" + words.Partial + "]" + partial[1] + partial[2];
    return words[text] ?? text;
  };
}
