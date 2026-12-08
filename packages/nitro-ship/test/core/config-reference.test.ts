import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";

test("the README config reference matches the shared types", async () => {
  const [readme, types] = await Promise.all([
    readFile(new URL("../../README.md", import.meta.url), "utf8"),
    readFile(new URL("../../src/core/types.ts", import.meta.url), "utf8"),
  ]);
  const from = types.indexOf("export type SecretRef");
  const to = types.indexOf("export interface RunOptions");
  const documented = readme.match(
    /<!-- BEGIN CONFIG REFERENCE -->\n```ts\n([\s\S]+?)\n```\n<!-- END CONFIG REFERENCE -->/,
  )?.[1];
  expect(documented).toBe(types.slice(from, to).trimEnd());
});
