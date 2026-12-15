/**
 * Keeps every family README in step with the code the docs site builds its pages from.
 *
 * For each `src/components/<slug>/README.md`:
 * - every name a README code sample imports from `nitro-blocks/<slug>` is exported by that subpath;
 * - public exports are documented in the README or, for primitives, in the shipped family reference;
 * - every `Compound.Member` the README names exists, and every member of a compound is named;
 * - every prop in a `## Props` table exists on the component (or type) its heading names, and every
 *   prop of that component appears in the table.
 * Export and member names are read from the source; prop names are compared by the TypeScript compiler.
 *
 * Run from `packages/nitro-blocks`: `bun scripts/check-docs.ts` (also part of `bun run test`).
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { name as packageName } from "../package.json";
import { catalog } from "../src/catalog";

const root = join(import.meta.dir, "..");
const components = join(root, "src/components");
const work = join(root, ".docs-check");
const familyReference = readFileSync(join(root, "skills", packageName, "references/families.md"), "utf8");
const referencedPrimitives = new Set(
  Array.from(familyReference.matchAll(/^- `(\w+Primitive)` parts:/gm), (match) => match[1]),
);

const stripComments = (source: string) =>
  source.replace(
    /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
    (token) => (token.startsWith("/") ? " " : token),
  );

function moduleFile(from: string, specifier: string) {
  const base = resolve(dirname(from), specifier).replace(/\.js$/, "");
  return [".ts", ".tsx", "/index.ts", "/index.tsx"].map((suffix) => base + suffix).find(existsSync);
}

/** Runtime (value) exports of a module, following local re-exports. Maps exported name → file that declares it. */
function runtimeExports(file: string, seen = new Set<string>()): Map<string, { file: string; local: string }> {
  const names = new Map<string, { file: string; local: string }>();
  if (seen.has(file)) return names;
  seen.add(file);
  const source = stripComments(readFileSync(file, "utf8"));
  for (const match of source.matchAll(
    /\bexport\s+(?:declare\s+)?(?:async\s+)?(?:const|let|var|function\*?|class|enum)\s+([A-Za-z_$][\w$]*)/g,
  ))
    names.set(match[1]!, { file, local: match[1]! });
  for (const match of source.matchAll(/\bexport\s+\*\s+from\s+["']([^"']+)["']/g)) {
    const target = match[1]!.startsWith(".") ? moduleFile(file, match[1]!) : undefined;
    if (target) for (const [name, origin] of runtimeExports(target, seen)) names.set(name, origin);
  }
  for (const match of source.matchAll(/\bexport\s+(type\s+)?\{([^}]*)\}(?:\s*from\s+["']([^"']+)["'])?/g)) {
    if (match[1]) continue;
    const target = match[3]?.startsWith(".") ? moduleFile(file, match[3]) : undefined;
    const inner = target ? runtimeExports(target, new Set(seen)) : undefined;
    for (const item of match[2]!.split(",")) {
      const binding = item.trim();
      if (!binding || binding.startsWith("type ")) continue;
      const [original, exported = original] = binding.split(/\s+as\s+/).map((s) => s.trim());
      if (inner) {
        const origin = inner.get(original!);
        if (origin) names.set(exported!, origin);
      } else names.set(exported!, { file, local: original! });
    }
  }
  return names;
}

/** Keys of `const Name = { A, B: c, ... }` in the declaring file, when the export is such an object. */
function compoundMembers(file: string, local: string): string[] | undefined {
  const source = stripComments(readFileSync(file, "utf8"));
  const match = new RegExp(`\\bconst\\s+${local}\\s*(?::[^=]+)?=\\s*\\{([^{}]*)\\}`).exec(source);
  if (!match) return undefined;
  return match[1]!
    .split(",")
    .map((entry) => entry.split(":")[0]!.trim())
    .filter((key) => /^[A-Z][\w$]*$/.test(key));
}

/** `## Heading` → body. */
function sections(text: string) {
  const map = new Map<string, string>();
  for (const chunk of text.split(/^## /m).slice(1)) {
    const end = chunk.indexOf("\n");
    map.set(chunk.slice(0, end).trim(), chunk.slice(end + 1));
  }
  return map;
}

/** `### Heading` and the names in the first column of the "Prop" table under it. */
function propTables(props: string) {
  const tables: { heading: string; props: string[] }[] = [];
  // Tables are introduced by `### Heading` or, in some families, by a line of only code names (`Button.Root`).
  const marked = props.replace(/^((?:`[\w.]+`(?:,\s*|\s+and\s+)?)+)\s*$/gm, "### $1");
  for (const chunk of marked.split(/^### /m).slice(1)) {
    const heading = chunk.slice(0, chunk.indexOf("\n")).trim();
    const rows = chunk.split("\n").filter((line) => line.startsWith("|"));
    if (!rows.length || !/^\|\s*Prop\s*\|/.test(rows[0]!)) continue;
    // First cell: `name`, `a`, `b`, "value / defaultValue" or `onChange(value)`.
    const names = rows.slice(2).flatMap((row) =>
      (row.split(/(?<!\\)\|/)[1] ?? "")
        .replace(/`/g, "")
        .replace(/\([^)]*\)/g, "")
        .split(/[,/]/)
        .map((item) => /^\s*([A-Za-z_$][\w$]*)/.exec(item)?.[1])
        .filter((name): name is string => Boolean(name)),
    );
    tables.push({ heading, props: names });
  }
  return tables;
}

const problems: string[] = [];
const typeChecks: { slug: string; what: string }[] = [];
const lines = [
  'import type { ComponentProps, JSXElementConstructor } from "react";',
  "type Keys<T> = T extends unknown ? keyof T : never;",
  "type PropsOf<T> = T extends JSXElementConstructor<any> ? ComponentProps<T> : T;",
  "type Ok<T> = [T] extends [never] ? true : { mismatch: T };",
];
let families = 0;

for (const slug of readdirSync(components).sort()) {
  const readmeFile = join(components, slug, "README.md");
  if (!existsSync(readmeFile)) continue;
  families++;
  const readme = readFileSync(readmeFile, "utf8");
  const mentioned = new Set(readme.match(/[A-Za-z_$][\w$]*/g) ?? []);
  const exports = runtimeExports(join(components, slug, "index.ts"));
  const ns = "F_" + slug.replace(/-/g, "_");
  const path = JSON.stringify(`../src/components/${slug}`);
  lines.push(`import * as ${ns} from ${path};`);
  const typeCheck = (what: string, declaration: string) => {
    typeChecks.push({ slug, what });
    lines.push(`// check ${typeChecks.length - 1}`, declaration);
  };

  // Imports in samples.
  const imported = new Set<string>();
  for (const match of readme.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+"([\w-]+)\/([\w-]+)"/g)) {
    if (match[2] !== packageName || match[3] !== slug) continue;
    for (const item of match[1]!.split(",")) {
      const name = item.replace(/^\s*type\s+/, "").split(/\s+as\s+/)[0]!.trim();
      if (name) imported.add(name);
    }
  }
  if (imported.size)
    typeCheck(
      "README samples import only exported names",
      `import type { ${[...imported].map((name) => `${name} as ${ns}__${name}`).join(", ")} } from ${path};`,
    );

  // Components, primitives and part hooks are the public surface the docs describe. Lower-case helpers
  // (metrics, style tables, pure state functions) are building blocks shared with tests and are not listed.
  const undocumented = [...exports.keys()].filter(
    (name) =>
      /^[A-Z][a-z]|Primitive$|^use\w+Part$/.test(name) &&
      !mentioned.has(name) &&
      !referencedPrimitives.has(name),
  );
  if (undocumented.length) problems.push(`${slug}: undocumented exports: ${undocumented.join(", ")}`);

  // Compound members.
  const compounds = new Map<string, string[]>();
  for (const [name, origin] of exports) {
    const members = /^[A-Z]/.test(name) ? compoundMembers(origin.file, origin.local) : undefined;
    if (members?.length) compounds.set(name, members);
  }
  // A part counts as named when the README writes `Owner.Part` for any compound of the family (aliases such as
  // ListRow/ListGroup share parts) or lists it in a Props heading (`### Trigger, Title`).
  const named = new Map<string, Set<string>>();
  const anyNamed = new Set<string>();
  for (const [, owner, member] of readme.matchAll(/\b([A-Z][\w$]*)\.([A-Z][\w$]*)\b/g)) {
    if (!compounds.has(owner!)) continue;
    if (!named.has(owner!)) named.set(owner!, new Set());
    named.get(owner!)!.add(member!);
    anyNamed.add(member!);
  }
  for (const heading of (sections(readme).get("Props") ?? "").matchAll(/^### (.*)$/gm))
    for (const name of heading[1]!.replace(/`/g, "").split(/,\s*|\s+and\s+/))
      anyNamed.add(name.trim().split(".").pop()!);
  for (const [owner, members] of compounds) {
    const seen = named.get(owner) ?? new Set();
    const unknown = [...seen].filter((member) => !members.includes(member));
    const unnamed = members.filter((member) => !seen.has(member) && !anyNamed.has(member));
    if (unknown.length) problems.push(`${slug}: README names parts that ${owner} does not have: ${unknown.map((m) => owner + "." + m).join(", ")}`);
    if (unnamed.length) problems.push(`${slug}: parts never named in the README: ${unnamed.map((m) => owner + "." + m).join(", ")}`);
  }
  const family = catalog.find((entry) => entry.slug === slug);
  const primary = family && compounds.has(family.name) ? family.name : [...compounds.keys()][0];

  // Props tables.
  const tables = propTables(sections(readme).get("Props") ?? "");
  const tabled = new Set(
    tables.flatMap(({ heading }) =>
      heading.replace(/`/g, "").split(/,\s*|\s+and\s+/).map((name) => name.trim().split(".").pop()!),
    ),
  );
  // A part that takes props of its own needs a table; parts without props (`key`/`ref` only) do not.
  if (primary)
    for (const member of compounds.get(primary)!)
      if (!tabled.has(member))
        typeCheck(
          `${primary}.${member} takes props but has no Props table`,
          `const c${typeChecks.length}: Ok<Exclude<Keys<PropsOf<typeof ${ns}.${primary}.${member}>>, "key" | "ref">> = true;`,
        );
  for (const { heading, props } of tables) {
    const targets = heading
      .replace(/`/g, "")
      .replace(/\s+entries$/, "")
      .split(/,\s*|\s+and\s+/)
      .map((name) => name.trim())
      .filter(Boolean);
    const types: string[] = [];
    for (const target of targets) {
      const [owner, member] = target.includes(".") ? target.split(".") : [undefined, target];
      if (owner && compounds.get(owner)?.includes(member!)) types.push(`PropsOf<typeof ${ns}.${owner}.${member}>`);
      else if (!owner && exports.has(member!)) types.push(`PropsOf<typeof ${ns}.${member}>`);
      else if (!owner && primary && compounds.get(primary)!.includes(member!))
        types.push(`PropsOf<typeof ${ns}.${primary}.${member}>`);
      else if (!owner && /^[A-Z]/.test(member!)) types.push(`${ns}.${member}`);
      else problems.push(`${slug}: Props heading "${heading}" names ${target}, which the family does not export`);
    }
    if (!types.length) continue;
    const documented = props.length ? [...new Set(props)].map((p) => JSON.stringify(p)).join(" | ") : "never";
    typeCheck(
      `Props "${heading}": documented props that the component does not accept`,
      `const c${typeChecks.length}: Ok<Exclude<${documented}, Keys<${types.join(" | ")}>>> = true;`,
    );
    for (const [i, type] of types.entries())
      typeCheck(
        `Props "${heading}": props of ${targets[i]} missing from the table`,
        `const c${typeChecks.length}: Ok<Exclude<Keys<${type}>, ${documented} | "key" | "ref">> = true;`,
      );
  }
}

rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
writeFileSync(join(work, "check.ts"), lines.join("\n") + "\n");
writeFileSync(
  join(work, "tsconfig.json"),
  JSON.stringify({
    extends: "../tsconfig.json",
    compilerOptions: { verbatimModuleSyntax: false },
    include: ["check.ts"],
  }),
);
const result = spawnSync(join(root, "node_modules/.bin/tsc"), ["-p", join(work, "tsconfig.json")], {
  encoding: "utf8",
});
rmSync(work, { recursive: true, force: true });
const output = (result.stdout ?? "") + (result.stderr ?? "");
const reported = new Set<number>();
for (const match of output.matchAll(/check\.ts\((\d+),\d+\): error TS\d+: ([^\n]*(?:\n {2,}[^\n]*)*)/g)) {
  let at = Number(match[1]) - 1;
  while (at >= 0 && !lines[at]!.startsWith("// check ")) at--;
  const id = at >= 0 ? Number(lines[at]!.slice(9)) : -1;
  if (reported.has(id)) continue;
  reported.add(id);
  const check = typeChecks[id];
  const detail = /mismatch: ([^;}]+)/.exec(match[2]!)?.[1] ?? match[2]!.replace(/\s+/g, " ");
  problems.push(`${check ? check.slug + ": " + check.what : "check.ts"}: ${detail.trim().slice(0, 300)}`);
}
if (result.status !== 0 && !reported.size) problems.push("tsc failed:\n" + output);

for (const problem of problems) console.log("✗ " + problem);
console.log(
  problems.length
    ? `\n${problems.length} README facts disagree with the code (${families} families).`
    : `README imports, exports, parts and props of ${families} families match the code (${typeChecks.length} compiler checks).`,
);
process.exit(problems.length ? 1 : 0);
