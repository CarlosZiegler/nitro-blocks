import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { usage } from "../../src/core/args.ts";

const root = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const exists = (path: string) => existsSync(new URL(path, root));
const skillPages = [
  "skills/nitro-ship/SKILL.md",
  "skills/nitro-ship/references/commands.md",
  "skills/nitro-ship/references/first-release.md",
];

test("the skill's usage text matches the CLI", () => {
  const documented = read("skills/nitro-ship/references/commands.md").match(
    /<!-- BEGIN USAGE -->\n```text\n([\s\S]+?)\n```\n<!-- END USAGE -->/,
  )?.[1];
  expect(documented).toBe(usage);
});

test("the skill documents every command", () => {
  const commands = [...usage.matchAll(/^ {2}([a-z]+)\b/gm)].map((match) => match[1]);
  const headings = read("skills/nitro-ship/references/commands.md");
  for (const command of commands) expect(headings).toContain(`\n## ${command}\n`);
});

test("the published package ships the skill and every page it links", () => {
  const manifest = JSON.parse(read("package.json")) as { files: string[] };
  for (const entry of ["skills", "llms.txt", "docs", "src", "bin"]) expect(manifest.files).toContain(entry);
  for (const [, link] of read("llms.txt").matchAll(/\]\(([^)#:]+)\)/g)) expect(exists(link!), link).toBe(true);
  for (const page of skillPages) {
    const text = read(page);
    for (const [, link] of text.matchAll(/\]\((references\/[^)#]+)\)/g))
      expect(exists(`skills/nitro-ship/${link}`), link).toBe(true);
    for (const [, path] of text.matchAll(/`((?:src|docs)\/[^`<*\s]+\.[a-z]+)`/g))
      expect(exists(path!), `${page}: ${path}`).toBe(true);
  }
});

test("the skill keeps account identifiers out of its examples", () => {
  const example = JSON.parse(read("../../apps/example/nitro-ship.json")) as {
    ios: { teamId?: string; appStoreConnect?: { apiKey?: { keyId: string; issuerId?: string } } };
  };
  const identifiers = [
    example.ios.teamId,
    example.ios.appStoreConnect?.apiKey?.keyId,
    example.ios.appStoreConnect?.apiKey?.issuerId,
  ].filter((value): value is string => Boolean(value) && !value!.startsWith("<"));
  for (const page of [...skillPages, "llms.txt"])
    for (const identifier of identifiers) expect(read(page)).not.toContain(identifier);
});

test("the repository's installable nitro-ship skill points at this one", () => {
  const frontmatter = (text: string) => text.match(/^---\n([\s\S]+?)\n---\n/)?.[1];
  const packaged = read("skills/nitro-ship/SKILL.md");
  const installable = read("../../skills/nitro-ship/SKILL.md");
  expect(frontmatter(installable)).toBe(frontmatter(packaged)!);
  expect(installable).toContain("node_modules/nitro-blocks-ship/skills/nitro-ship/SKILL.md");
  expect(installable).toContain("packages/nitro-blocks-ship/skills/nitro-ship/SKILL.md");
});
