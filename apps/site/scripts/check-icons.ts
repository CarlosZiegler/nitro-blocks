/**
 * Check that the published Icons page shows every glyph the kit ships, under its SF Symbol name
 * and aliases, in every language. `iconGallery()` itself fails when a glyph file, the glyph
 * names, the image registry and the alias map disagree.
 *
 * Run after `pnpm build`: `bun scripts/check-icons.ts`.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { languages, pathFor } from "../src/lib/languages";
import { iconGallery } from "./icons";

const site = join(import.meta.dirname, "..");
const { glyphs, iosOnly } = iconGallery();
const errors: string[] = [];
for (const lang of languages) {
  const page = join(site, "dist/client", pathFor(lang, "/docs/icons/"), "index.html");
  if (!existsSync(page)) {
    errors.push(`${lang}: no Icons page at ${page}`);
    continue;
  }
  const html = readFileSync(page, "utf8");
  const markdown = readFileSync(join(site, "public/markdown", lang, "icons.md"), "utf8");
  for (const { glyph, symbol, aliases } of glyphs) {
    const card = html.match(new RegExp(`<li[^>]*data-glyph="${glyph}"[\\s\\S]*?</li>`))?.[0];
    if (!card) errors.push(`${lang}: no gallery entry for glyph ${glyph}`);
    else {
      if (!card.includes("<svg")) errors.push(`${lang}: ${glyph} has no drawing`);
      for (const name of [symbol, ...aliases])
        if (!card.includes(`<code>${name}</code>`) && !card.includes(`>${name}</code>`))
          errors.push(`${lang}: ${glyph} does not name ${name}`);
    }
    if (!markdown.includes("`" + glyph + "`"))
      errors.push(`${lang}: Markdown export misses ${glyph}`);
  }
  for (const { symbol } of iosOnly)
    if (!html.includes(`data-symbol="${symbol}"`))
      errors.push(`${lang}: no iOS-only entry for ${symbol}`);
  if (/<img[^>]+sf-?symbol/i.test(html)) errors.push(`${lang}: the page embeds an SF Symbol image`);
}
console.log(
  `${glyphs.length} kit glyphs, ${glyphs.reduce((n, g) => n + g.aliases.length, 0)} aliases and ` +
    `${iosOnly.length} iOS-only names × ${languages.length} languages. ${errors.length} problems.`,
);
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
