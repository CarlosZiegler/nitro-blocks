/**
 * Type-checks every TypeScript example in the agent skill against the kit's current source.
 *
 *   bun scripts/check-skill-snippets.ts
 *
 * Examples that import `../src/screens/<Name>` get the skill's own screen example at that path.
 * The harness example resolves `nitro-ui-harness` from the example app in this repository.
 */
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { spawnSync } from "node:child_process";
import { packageRoot } from "./skill-reference";

const skill = join(packageRoot, "skills/nitroui-kit");
const pages = ["SKILL.md", ...new Bun.Glob("references/*.md").scanSync(skill)].sort();
const work = mkdtempSync(join(packageRoot, ".skill-snippets-"));
let status = 1;
try {
  mkdirSync(join(work, "__tests__"));
  mkdirSync(join(work, "src/screens"), { recursive: true });
  let count = 0;
  for (const page of pages) {
    const text = readFileSync(join(skill, page), "utf8");
    [...text.matchAll(/^```tsx?\n([\s\S]*?)^```/gm)].forEach(([, body], index) => {
      const name = `${basename(page, ".md")}-${index}.tsx`;
      const screen = body!.match(/export function (\w+)/)?.[1];
      if (screen && body!.includes("Labels")) writeFileSync(join(work, "src/screens", `${screen}.tsx`), body!);
      writeFileSync(join(work, body!.includes("../src/screens/") ? "__tests__" : ".", name), body!);
      count += 1;
    });
  }
  const harness = realpathSync(join(packageRoot, "../../apps/example/node_modules/nitro-ui-harness"));
  writeFileSync(
    join(work, "tsconfig.json"),
    JSON.stringify({
      extends: "../tsconfig.json",
      compilerOptions: { types: ["bun"], paths: { "nitro-ui-harness": [harness] } },
      include: ["**/*.tsx"],
    }),
  );
  const tsc = join(packageRoot, "node_modules/.bin/tsc");
  const result = spawnSync(tsc, ["--noEmit", "-p", join(work, "tsconfig.json")], { stdio: "inherit" });
  status = result.status ?? 1;
  console.log(`${count} skill examples, tsc exit ${status}.`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
process.exitCode = status;
