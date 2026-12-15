/**
 * The icon gallery's data, read from the kit: the Android glyph names, their SVG files, the image
 * registry and the SF Symbol aliases. The build stops when any of these disagree, so a new glyph
 * cannot ship without a gallery entry and a name.
 */
import { parse } from "@babel/parser";
import { isIdentifier, isStringLiteral, traverseFast, type Node } from "@babel/types";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import {
  androidGlyphName,
  androidGlyphNames,
} from "../../../packages/nitro-blocks/src/native/icon/android-glyphs";

const root = join(import.meta.dirname, "../../..");
const iconDir = join(root, "packages/nitro-blocks/src/native/icon");

export type GalleryGlyph = {
  /** The kit's Android glyph, also the SVG file name. */
  glyph: string;
  /** The SF Symbol whose dotted name matches the glyph. */
  symbol: string;
  /** Other SF Symbols that draw the same glyph on Android. */
  aliases: string[];
  /** The glyph's markup, tinted with `currentColor`. */
  svg: string;
};
export type IosOnlySymbol = { symbol: string; usedIn: string[] };
export type IconGallery = { glyphs: GalleryGlyph[]; iosOnly: IosOnlySymbol[] };

const symbolName = /^[a-z][a-z0-9]*(?:\.[a-z0-9]+)*$/;

function objectEntries(file: string, name: string) {
  const tree = parse(readFileSync(file, "utf8"), {
    sourceType: "module",
    plugins: ["typescript", "jsx"],
  });
  const entries: [string, string][] = [];
  traverseFast(tree, (node: Node) => {
    if (node.type !== "VariableDeclarator" || !isIdentifier(node.id, { name })) return;
    if (node.init?.type !== "ObjectExpression")
      throw new Error(`${file}: ${name} is not an object literal`);
    for (const property of node.init.properties) {
      if (property.type !== "ObjectProperty") throw new Error(`${file}: ${name} has a spread`);
      const key = isStringLiteral(property.key)
        ? property.key.value
        : isIdentifier(property.key)
          ? property.key.name
          : undefined;
      const value = isStringLiteral(property.value)
        ? property.value.value
        : isIdentifier(property.value)
          ? property.value.name
          : undefined;
      if (key === undefined || value === undefined)
        throw new Error(`${file}: ${name} has a computed entry`);
      entries.push([key, value]);
    }
  });
  if (!entries.length) throw new Error(`${file}: ${name} not found`);
  return entries;
}

/** Keep only `<svg>` and `<path>` from the kit's own files, and tint them with the text color. */
function inlineSvg(file: string) {
  const source = readFileSync(file, "utf8").trim();
  const tags = [...source.matchAll(/<\/?([a-zA-Z]+)/g)].map((m) => m[1]);
  const unknown = tags.filter((tag) => tag !== "svg" && tag !== "path");
  if (unknown.length) throw new Error(`${file}: unexpected <${unknown[0]}> in a kit glyph`);
  if (/\son[a-z]+=|href=|style=/i.test(source)) throw new Error(`${file}: scripted or styled SVG`);
  return source
    .replace(/\s(width|height)="[^"]*"/g, "")
    .replace(/(fill|stroke)="#0{3,6}"/g, '$1="currentColor"')
    .replace("<svg ", '<svg aria-hidden="true" focusable="false" ')
    .replace(/>\s+</g, "><");
}

/** SF Symbols named in the kit's docs and the example app that have no Android glyph. */
function iosOnlySymbols(glyphSymbols: Set<string>): IosOnlySymbol[] {
  const files = [
    ...readdirSync(join(root, "packages/nitro-blocks/src/components"), { recursive: true })
      .map(String)
      .filter((f) => f.endsWith("README.md"))
      .map((f) => join(root, "packages/nitro-blocks/src/components", f)),
    ...readdirSync(join(root, "apps/site/content/docs"))
      .filter((f) => f.endsWith(".mdx"))
      .map((f) => join(root, "apps/site/content/docs", f)),
    ...readdirSync(join(root, "apps/example/src/demos"), { recursive: true })
      .map(String)
      .filter((f) => f.endsWith(".tsx"))
      .map((f) => join(root, "apps/example/src/demos", f)),
  ].sort();
  const prop =
    /\b(?:symbol|icon|leadingIcon|trailingIcon|iosSymbol|sfSymbol)(?:=\{?|:\s*)["']([^"']+)["']/g;
  const found = new Map<string, Set<string>>();
  for (const file of files) {
    for (const [, symbol] of readFileSync(file, "utf8").matchAll(prop)) {
      if (!symbolName.test(symbol) || glyphSymbols.has(symbol) || androidGlyphName(symbol))
        continue;
      const usedIn = found.get(symbol) ?? new Set();
      usedIn.add(relative(root, file));
      found.set(symbol, usedIn);
    }
  }
  return [...found]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([symbol, usedIn]) => ({ symbol, usedIn: [...usedIn] }));
}

export function iconGallery(): IconGallery {
  const names: readonly string[] = androidGlyphNames;
  const problems: string[] = [];
  const files = readdirSync(join(iconDir, "glyphs"))
    .filter((f) => f.endsWith(".svg"))
    .map((f) => f.slice(0, -4));
  for (const file of files)
    if (!names.includes(file)) problems.push(`glyphs/${file}.svg is not in androidGlyphNames`);
  for (const name of names)
    if (!files.includes(name))
      problems.push(`androidGlyphNames has ${name} without glyphs/${name}.svg`);
  const images = new Map(objectEntries(join(iconDir, "glyphs.ts"), "androidGlyphImages"));
  for (const name of names)
    if (!images.has(name)) problems.push(`androidGlyphImages has no ${name}`);
  for (const key of images.keys())
    if (!names.includes(key))
      problems.push(`androidGlyphImages has ${key}, which is not a glyph name`);
  const aliases = objectEntries(join(iconDir, "android-glyphs.ts"), "aliases");
  for (const [alias, glyph] of aliases) {
    if (!names.includes(glyph)) problems.push(`alias ${alias} points to unknown glyph ${glyph}`);
    if (!symbolName.test(alias)) problems.push(`alias ${alias} is not an SF Symbol name`);
    if (androidGlyphName(alias) !== glyph)
      problems.push(`alias ${alias} does not resolve to ${glyph}`);
  }
  const glyphs = names.map((glyph) => {
    const symbol = glyph.replaceAll("-", ".");
    if (androidGlyphName(symbol) !== glyph) problems.push(`${symbol} does not resolve to ${glyph}`);
    return {
      glyph,
      symbol,
      aliases: aliases.filter(([, target]) => target === glyph).map(([alias]) => alias),
      svg: inlineSvg(join(iconDir, "glyphs", glyph + ".svg")),
    };
  });
  if (problems.length)
    throw new Error("Icon gallery is out of sync with the kit:\n" + problems.join("\n"));
  const covered = new Set(glyphs.flatMap((g) => [g.symbol, ...g.aliases]));
  return { glyphs, iosOnly: iosOnlySymbols(covered) };
}
