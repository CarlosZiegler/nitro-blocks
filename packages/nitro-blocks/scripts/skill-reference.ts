/**
 * Generates the agent skill's family reference and the package's llms.txt from the catalog and
 * the family sources, so neither can drift from the code.
 *
 *   bun scripts/skill-reference.ts          write the files
 *   bun scripts/skill-reference.ts --check  exit 1 when a checked-in file differs
 *
 * `test/skill-reference.test.ts` runs the same check in the package's test suite.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { name as packageName } from "../package.json";
import { catalog, categories, type CatalogEntry, type Implementation } from "../src/catalog";

export const packageRoot = fileURLToPath(new URL("..", import.meta.url));
export const skillDir = `skills/${packageName}`;
export const generatedFiles = {
  families: `${skillDir}/references/families.md`,
  llms: "llms.txt",
} as const;

const implementation: Record<Implementation, string> = {
  native: "native host",
  composed: "composed",
  navigation: "native presentation",
};

export type FamilyFacts = {
  entry: CatalogEntry;
  valueExports: string[];
  typeExports: string[];
  compounds: { name: string; parts: string[]; callable: boolean }[];
  primitives: { name: string; parts: string[] }[];
  controllerActions: string[];
  agentActions: string[];
  /** Action names a README table lists that no source file of the family mentions. */
  undocumentedInSource: string[];
};

const read = (path: string) => readFileSync(join(packageRoot, path), "utf8");
const transpiler = new Bun.Transpiler({ loader: "tsx" });
const code = (name: string) => "`" + name + "`";
const list = (names: readonly string[]) => names.map(code).join(", ");

/** The family's files and every module they reach through relative imports, as one text. */
function importGraph(dir: string): string {
  const seen = new Set<string>();
  const pending = readdirSync(join(packageRoot, dir))
    .filter((file) => /\.tsx?$/.test(file))
    .map((file) => join(packageRoot, dir, file));
  const texts: string[] = [];
  while (pending.length) {
    const file = pending.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const text = readFileSync(file, "utf8");
    texts.push(text);
    for (const [, specifier] of text.matchAll(/from\s+"(\.{1,2}\/[^"]+)"/g)) {
      const base = join(dirname(file), specifier!);
      const target = [base, base + ".ts", base + ".tsx", join(base, "index.ts")].find(
        (candidate) => existsSync(candidate) && /\.tsx?$/.test(candidate),
      );
      if (target && !relative(packageRoot, target).startsWith("..")) pending.push(target);
    }
  }
  return texts.join("\n");
}

function typeExports(index: string): string[] {
  const names = new Set<string>();
  for (const [, body] of index.matchAll(/export\s+type\s*\{([^}]*)\}/g))
    for (const item of body!.split(",")) {
      const name = item.trim().split(/\s+as\s+/).at(-1);
      if (name) names.add(name);
    }
  for (const [, name] of index.matchAll(/export\s+(?:type|interface)\s+(\w+)/g)) names.add(name!);
  return [...names].sort();
}

function objectKeys(body: string): string[] {
  return body
    .split(",")
    .map((item) => item.trim().split(":")[0]!.trim())
    .filter((key) => /^[A-Z]\w*$/.test(key));
}

function compounds(sources: string, values: readonly string[]) {
  const found: FamilyFacts["compounds"] = [];
  for (const name of values) {
    if (!/^[A-Z]/.test(name)) continue;
    const literal = sources.match(new RegExp(`export const ${name} = \\{([^}]*)\\}`));
    const assigned = sources.match(
      new RegExp(`export const ${name} = Object\\.assign\\(\\w+, \\{([^}]*)\\}\\)`),
    );
    const body = literal?.[1] ?? assigned?.[1];
    if (body) found.push({ name, parts: objectKeys(body), callable: Boolean(assigned) });
  }
  return found;
}

function primitives(source: string) {
  return [
    ...source.matchAll(
      /export const (\w+Primitive) = definePrimitive<[\s\S]*?>\(\)\(\{\s*parts:\s*\[([^\]]*)\]/g,
    ),
  ].map(([, name, parts]) => ({
    name: name!,
    parts: [...parts!.matchAll(/"([^"]+)"/g)].map((match) => match[1]!),
  }));
}

/** Action names from the "Action" column of every table in a README section. */
export function sectionActions(readme: string, heading: string): string[] {
  const section = readme.split(/^## /m).find((part) => part.startsWith(heading + "\n"));
  if (!section) return [];
  const names = new Set<string>();
  let column = -1;
  for (const line of section.split("\n")) {
    if (!line.startsWith("|")) {
      column = -1;
      continue;
    }
    const cells = line.split(/(?<!\\)\|/).slice(1, -1).map((cell) => cell.trim());
    if (column < 0) {
      column = cells.indexOf("Action");
      continue;
    }
    const cell = cells[column];
    if (!cell || /^-+$/.test(cell)) continue;
    for (const [name] of cell.replaceAll("`", "").matchAll(/\b[a-z][A-Za-z]*\b/g)) names.add(name);
  }
  return [...names];
}

export function familyFacts(entry: CatalogEntry): FamilyFacts {
  const dir = `src/components/${entry.slug}`;
  const index = read(`${dir}/index.ts`);
  const files = readdirSync(join(packageRoot, dir)).filter((file) => /\.tsx?$/.test(file));
  const sources = files.map((file) => read(`${dir}/${file}`)).join("\n");
  const reachable = importGraph(dir);
  const readme = read(`${dir}/README.md`);
  const valueExports = [...transpiler.scan(index).exports].sort();
  const controllerActions = sectionActions(readme, "Controller API");
  const agentActions = sectionActions(readme, "Agent API");
  const undocumentedInSource = [...new Set([...controllerActions, ...agentActions])].filter(
    (name) => !new RegExp(`\\b${name}\\b`).test(reachable),
  );
  return {
    entry,
    valueExports,
    typeExports: typeExports(index),
    compounds: compounds(sources, valueExports),
    primitives: primitives(read(`${dir}/primitive.ts`)),
    controllerActions,
    agentActions,
    undocumentedInSource,
  };
}

function familySection(facts: FamilyFacts): string {
  const { entry } = facts;
  const traits = [entry.category, implementation[entry.implementation]];
  if (entry.glass) traits.push("Liquid Glass with an opaque fallback");
  const compoundNames = new Set(facts.compounds.map((compound) => compound.name));
  const primitiveNames = new Set(facts.primitives.map((primitive) => primitive.name));
  const others = facts.valueExports.filter(
    (name) => !compoundNames.has(name) && !primitiveNames.has(name),
  );
  const lines = [
    `### ${entry.name}`,
    "",
    `${entry.summary} Import from ${code(packageName + "/" + entry.slug)} (${traits.join(", ")}).`,
    "",
  ];
  for (const compound of facts.compounds) {
    const parts = list(compound.parts.map((part) => `${compound.name}.${part}`));
    lines.push(
      `- ${code(compound.name)}${compound.callable ? " (also renders directly)" : ""}: ${parts}`,
    );
  }
  for (const primitive of facts.primitives)
    lines.push(`- ${code(primitive.name)} parts: ${list(primitive.parts)}`);
  lines.push(
    `- Controller actions: ${facts.controllerActions.length ? list(facts.controllerActions) : "none"}`,
    `- Agent actions: ${facts.agentActions.length ? list(facts.agentActions) : "none, read-only or not registered"}`,
  );
  if (others.length) lines.push(`- Other exports: ${list(others)}`);
  if (facts.typeExports.length) lines.push(`- Types: ${list(facts.typeExports)}`);
  lines.push(`- Docs: ${code(`src/components/${entry.slug}/README.md`)}`, "");
  return lines.join("\n");
}

export function renderFamilies(all: readonly FamilyFacts[]): string {
  const out = [
    `<!-- Generated by scripts/skill-reference.ts from src/catalog.ts and each family's index.ts, primitive.ts and README.md. Do not edit by hand: run \`pnpm --filter ${packageName} skill:reference\`. -->`,
    "",
    "# Component families",
    "",
    `${all.length} families in ${categories.length} categories, in catalog order (\`src/catalog.ts\`). Import each family from \`${packageName}/<slug>\`. This page lists what each family exports. Read the family's README before you write it: it has the props, defaults, variants, sizes, states, accessibility and platform notes. It ships in the package at \`node_modules/${packageName}/src/components/<slug>/README.md\`.`,
    "",
    "- **Compound parts** are the named parts you nest under `Root`. A family whose compound also renders directly accepts its props without `.Root`.",
    "- **Primitive parts** are the part names `definePrimitive` declares. A family's `styles` prop and the `part` prop of its parts take its `<Name>Part` type: check the README's Styles section for the exact keys.",
    "- **Controller actions** are the methods on `api.current` after `<name>Primitive.createApi()`, from the README's Controller API table.",
    "- **Agent actions** are what `snapshot()` can list for an agent, from the README's Agent API table. A destructive action may need a localized `confirm` before it is listed.",
    "",
    "| Family | Import | Use it for |",
    "| --- | --- | --- |",
    ...all.map(
      ({ entry }) => `| ${entry.name} | ${code(packageName + "/" + entry.slug)} | ${entry.summary} |`,
    ),
    "",
  ];
  for (const category of categories) {
    out.push(`## ${category.title}`, "");
    for (const facts of all.filter(({ entry }) => entry.category === category.id))
      out.push(familySection(facts));
  }
  return out.join("\n").trimEnd() + "\n";
}

export function renderLlms(all: readonly FamilyFacts[]): string {
  return [
    "# Nitro Blocks",
    "",
    "> A native-first component kit for NitroUI apps: typed component families with named parts and controllers, an agent registry, a semantic theme and Liquid Glass on iOS 26 with an opaque fallback. Every file below ships in this package and matches its version.",
    "",
    "Generated by `scripts/skill-reference.ts`. Online docs: https://nitroblocks.dev/docs/",
    "",
    "## Start here",
    "",
    `- [Agent skill](${skillDir}/SKILL.md): how an agent builds a NitroUI screen with the kit, makes it agent-ready and tests it.`,
    `- [Component families](${generatedFiles.families}): every family's import, parts, controller and agent actions, generated from the source.`,
    "- [README](README.md): the component model in one page.",
    "- [Install from npm](INSTALL.md) with `bun add nitro-blocks nitro-ui-glass@0.6.1 nitro-links@0.6.1`, then run `bun run nitro-ui prepare`. Use shadcn to copy a family for editing.",
    "- [Contributing](CONTRIBUTING.md): the contract every family follows, for writing a new one.",
    "",
    "## Foundations",
    "",
    "- [Core](src/core/index.ts): `definePrimitive`, `createController`, `createValue`, `activate`, `ActionDetails`, action statuses.",
    "- [Theme](src/theme/index.ts): `ThemeProvider`, `useTheme`, `useTokens`, `textStyle`, `motionDuration`, `resolveMaterial`; tokens in [tokens.ts](src/theme/tokens.ts).",
    "- [Parts](src/parts/index.ts): `createParts`, `PartStyles`, `usePartStyles`.",
    "- [Agent](src/agent/index.ts): `createAgentRegistry`, `AgentProvider`, `AgentScope`, `AgentPresentation`, `useAgentControl`, `action`; the registry in [registry.ts](src/agent/registry.ts).",
    "- [Testing](src/testing/index.ts): `createTestRegistry`, `createTestDriver`.",
    "- [Catalog](src/catalog.ts): the family list with category, implementation and glass flag.",
    "- [Foldables](src/foldable/index.ts): `FoldAwareSplit`, `TabletopLayout`, `FoldSafeContainer`, `FoldSafeOverlays`, `useAdaptiveColumns`, `FoldToolbarDock`, `useFoldSidebarWidth`; in progress, needs the `nitro-blocks-foldable` native module, which is not on npm yet.",
    "",
    "## Families",
    "",
    ...all.map(
      ({ entry }) =>
        `- [${entry.name}](src/components/${entry.slug}/README.md): ${entry.summary} Import \`${packageName}/${entry.slug}\`.`,
    ),
    "",
  ].join("\n");
}

export function renderAll() {
  const all = catalog.map(familyFacts);
  return {
    facts: all,
    files: {
      [generatedFiles.families]: renderFamilies(all),
      [generatedFiles.llms]: renderLlms(all),
    } as Record<string, string>,
  };
}

if (import.meta.main) {
  const check = process.argv.includes("--check");
  const { facts, files } = renderAll();
  const missing = facts.filter((family) => family.undocumentedInSource.length);
  for (const family of missing)
    console.error(
      `${family.entry.slug}: README actions not found in source: ${family.undocumentedInSource.join(", ")}`,
    );
  let stale = 0;
  for (const [path, content] of Object.entries(files)) {
    const file = join(packageRoot, path);
    let current = "";
    try {
      current = readFileSync(file, "utf8");
    } catch {}
    if (current === content) continue;
    if (check) {
      stale += 1;
      console.error(`${path} is out of date. Run: pnpm --filter ${packageName} skill:reference`);
    } else {
      writeFileSync(file, content);
      console.log(`Wrote ${path}`);
    }
  }
  process.exitCode = stale || missing.length ? 1 : 0;
}
