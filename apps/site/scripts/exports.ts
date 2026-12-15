/**
 * The runtime value exports of a family's `index.ts`, resolved across local re-export chains
 * (including `export * from ...`) at build time so component pages and implementation coverage
 * reflect real runtime exports rather than type-only barrels.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const componentsDir = [
  join(process.cwd(), "../../packages/nitro-blocks/src/components"),
  join(process.cwd(), "packages/nitro-blocks/src/components"),
].find((dir) => existsSync(dir));

export type FamilyExports = {
  components: string[];
  primitives: string[];
  others: string[];
  hasDefault: boolean;
};

/** Strip line and block comments while keeping string and template literals intact. */
function stripComments(source: string): string {
  return source.replace(
    /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
    (token) => (token.startsWith("/") ? " " : token),
  );
}

function isFile(path: string): boolean {
  return existsSync(path) && statSync(path).isFile();
}

function resolveRelativeModule(fromFile: string, specifier: string): string | undefined {
  if (!specifier.startsWith(".")) return undefined;
  const base = resolve(dirname(fromFile), specifier);
  const stripped = base.replace(/\.(?:[cm]?js|jsx)$/, "");
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.mts`,
    `${base}.js`,
    `${base}.jsx`,
    `${stripped}.ts`,
    `${stripped}.tsx`,
    `${stripped}.mts`,
    join(base, "index.ts"),
    join(base, "index.tsx"),
    join(base, "index.mts"),
    join(base, "index.js"),
    join(base, "index.jsx"),
  ];
  return candidates.find(isFile);
}

function parseBindingList(raw: string): Array<{ original: string; exported: string }> {
  const bindings: Array<{ original: string; exported: string }> = [];
  for (const part of raw.split(",")) {
    const item = part.trim();
    if (!item || /^type\s+/.test(item)) continue;
    const pieces = item.split(/\s+as\s+/);
    const original = pieces[0]?.trim();
    const exported = (pieces[1] ?? pieces[0])?.trim();
    if (original && exported) bindings.push({ original, exported });
  }
  return bindings;
}

function collectDestructuredNames(raw: string): string[] {
  const names: string[] = [];
  for (const part of raw.split(",")) {
    const item = part.trim().replace(/=.*$/, "").trim();
    if (!item) continue;
    const colon = item.lastIndexOf(":");
    const name = (colon >= 0 ? item.slice(colon + 1) : item).replace(/^\.\.\./, "").trim();
    if (/^[A-Za-z_$][\w$]*$/.test(name)) names.push(name);
  }
  return names;
}

function collectLocalTypeOnlyNames(source: string): { types: Set<string>; values: Set<string> } {
  const types = new Set<string>();
  const values = new Set<string>();

  for (const match of source.matchAll(/\b(?:type|interface)\s+([A-Za-z_$][\w$]*)/g)) {
    if (match[1]) types.add(match[1]);
  }
  for (const match of source.matchAll(
    /(?<!declare\s)\b(?:const|let|var|function\*?|class|enum)\s+([A-Za-z_$][\w$]*)/g,
  )) {
    if (match[1]) values.add(match[1]);
  }
  for (const match of source.matchAll(/\bimport\s+(?!type\b)([^;]+?)\s+from\s+["']/g)) {
    const clause = match[1] ?? "";
    const defaultMatch = clause.match(/^([A-Za-z_$][\w$]*)/);
    if (defaultMatch?.[1]) values.add(defaultMatch[1]);
    const nsMatch = clause.match(/\*\s+as\s+([A-Za-z_$][\w$]*)/);
    if (nsMatch?.[1]) values.add(nsMatch[1]);
    const braceMatch = clause.match(/\{([^}]*)\}/);
    if (braceMatch?.[1]) {
      for (const { exported } of parseBindingList(braceMatch[1])) values.add(exported);
    }
  }
  return { types, values };
}

function collectRuntimeExports(filePath: string, chain: Set<string>): Set<string> {
  if (chain.has(filePath) || !isFile(filePath)) return new Set();
  const nextChain = new Set(chain);
  nextChain.add(filePath);

  const source = stripComments(readFileSync(filePath, "utf8"));
  const names = new Set<string>();
  const { types: localTypes, values: localValues } = collectLocalTypeOnlyNames(source);

  // Direct runtime declarations: export const/let/var/function/class/enum (excluding `export declare`).
  for (const match of source.matchAll(
    /\bexport\s+(?!declare\b)(?:(?:async\s+)?function\s*\*?|(?:abstract\s+)?class|(?:const\s+)?enum|const|let|var)\s+([A-Za-z_$][\w$]*)/g,
  )) {
    if (match[1]) names.add(match[1]);
  }
  for (const match of source.matchAll(/\bexport\s+(?!declare\b)(?:const|let|var)\s+\{([^}]*)\}/g)) {
    for (const name of collectDestructuredNames(match[1] ?? "")) names.add(name);
  }
  if (/\bexport\s+default\b(?!\s+(?:interface|type)\b)/.test(source)) {
    names.add("default");
  }

  // Wildcard re-exports: `export * from "..."` and `export * as ns from "..."` (excluding `export type *`).
  for (const match of source.matchAll(
    /\bexport\s+(type\s+)?\*\s*(?:as\s+([A-Za-z_$][\w$]*)\s*)?from\s+["']([^"']+)["']/g,
  )) {
    if (match[1]) continue;
    const alias = match[2];
    const specifier = match[3] ?? "";
    const target = resolveRelativeModule(filePath, specifier);
    if (target) {
      const sub = collectRuntimeExports(target, nextChain);
      if (alias) {
        if (sub.size > 0) names.add(alias);
      } else {
        for (const name of sub) {
          if (name !== "default") names.add(name);
        }
      }
    } else if (!specifier.startsWith(".") && alias) {
      names.add(alias);
    }
  }

  // Named exports and re-exports: `export { a, b as c } [from "..."]` (excluding `export type { ... }`).
  for (const match of source.matchAll(
    /\bexport\s+(type\s+)?\{([^}]*)\}(?:\s*from\s+["']([^"']+)["'])?/g,
  )) {
    if (match[1]) continue;
    const bindings = parseBindingList(match[2] ?? "");
    const specifier = match[3];
    if (specifier) {
      const target = resolveRelativeModule(filePath, specifier);
      if (target) {
        const sub = collectRuntimeExports(target, nextChain);
        for (const { original, exported } of bindings) {
          if (sub.has(original)) names.add(exported);
        }
      } else if (!specifier.startsWith(".")) {
        for (const { exported } of bindings) names.add(exported);
      }
    } else {
      for (const { original, exported } of bindings) {
        if (localTypes.has(original) && !localValues.has(original)) continue;
        names.add(exported);
      }
    }
  }

  return names;
}

const exportsBySlug = new Map<string, FamilyExports>();

export function familyExports(slug: string): FamilyExports {
  const cached = exportsBySlug.get(slug);
  if (cached) return cached;

  const empty: FamilyExports = { components: [], primitives: [], others: [], hasDefault: false };
  if (!componentsDir) return empty;
  const file = join(componentsDir, slug, "index.ts");
  if (!isFile(file)) return empty;

  const resolved = collectRuntimeExports(file, new Set());
  const hasDefault = resolved.has("default");
  resolved.delete("default");
  const all = [...resolved];
  const primitives = all.filter((name) => /Primitive$/.test(name));
  // PascalCase names are components; SCREAMING_CASE constants such as `HIGHLIGHT_OPACITY` are not.
  const components = all.filter((name) => /^[A-Z][a-z]/.test(name));
  const others = all.filter((name) => !primitives.includes(name) && !components.includes(name));
  const result: FamilyExports = { components, primitives, others, hasDefault };
  exportsBySlug.set(slug, result);
  return result;
}

export function hasFamilyExports(slug: string): boolean {
  const exported = familyExports(slug);
  return (
    exported.components.length > 0 ||
    exported.primitives.length > 0 ||
    exported.others.length > 0 ||
    exported.hasDefault
  );
}
