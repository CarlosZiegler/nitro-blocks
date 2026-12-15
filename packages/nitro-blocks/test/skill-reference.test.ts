import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { catalog } from "../src/catalog";
import { packageRoot, renderAll } from "../scripts/skill-reference";

const { facts, files } = renderAll();
const manifest = JSON.parse(readFileSync(join(packageRoot, "package.json"), "utf8")) as {
  exports: Record<string, string>;
  files: string[];
};

test("the skill's family reference and llms.txt match the catalog and sources", () => {
  for (const [path, expected] of Object.entries(files)) {
    const current = existsSync(join(packageRoot, path))
      ? readFileSync(join(packageRoot, path), "utf8")
      : "";
    expect(current, `${path} is stale: run pnpm --filter nitro-blocks skill:reference`).toBe(expected);
  }
});

test("every action a README table names exists in the family's import graph", () => {
  const missing = facts
    .filter((family) => family.undocumentedInSource.length)
    .map((family) => `${family.entry.slug}: ${family.undocumentedInSource.join(", ")}`);
  expect(missing).toEqual([]);
});

test("every catalog family has a package export, a compound and a primitive", () => {
  for (const family of facts) {
    const { slug } = family.entry;
    expect(manifest.exports[`./${slug}`]).toBe(`./src/components/${slug}/index.ts`);
    expect(family.compounds.length, `${slug} compound`).toBeGreaterThan(0);
    expect(family.primitives.length, `${slug} primitive`).toBeGreaterThan(0);
  }
  expect(facts.length).toBe(catalog.length);
});

test("the published package ships the skill and the docs index", () => {
  expect(manifest.files).toContain("skills");
  expect(manifest.files).toContain("llms.txt");
  const skill = readFileSync(join(packageRoot, "skills/nitro-blocks/SKILL.md"), "utf8");
  for (const [, link] of skill.matchAll(/\]\((references\/[^)#]+)/g))
    expect(existsSync(join(packageRoot, "skills/nitro-blocks", link!)), link).toBe(true);
  for (const [, link] of files["llms.txt"]!.matchAll(/\]\(([^)#]+)\)/g))
    expect(existsSync(join(packageRoot, link!)), link).toBe(true);
});

test("hand-written skill pages only cite entries and source files that exist", () => {
  const skill = join(packageRoot, "skills/nitro-blocks");
  const pages = ["SKILL.md", ...new Bun.Glob("references/*.md").scanSync(skill)].filter(
    (page) => page !== "references/families.md",
  );
  const problems: string[] = [];
  for (const page of pages) {
    const text = readFileSync(join(skill, page), "utf8");
    for (const [, entry] of text.matchAll(/nitro-blocks\/([a-z-]+)(?![a-z-]*\.\w)/g))
      if (entry !== "runtime" && entry !== "src" && entry !== "skills" && !manifest.exports[`./${entry}`])
        problems.push(`${page}: nitro-blocks/${entry} is not a package export`);
    for (const [, path] of text.matchAll(/`((?:src|test)\/[^`<*\s]+\.[a-z]+)`/g))
      if (!existsSync(join(packageRoot, path!))) problems.push(`${page}: ${path} does not exist`);
    for (const [, file] of text.matchAll(/`([A-Z]+\.md)`/g))
      if (!existsSync(join(packageRoot, file!))) problems.push(`${page}: ${file} is not in the package`);
  }
  expect(problems).toEqual([]);
});
