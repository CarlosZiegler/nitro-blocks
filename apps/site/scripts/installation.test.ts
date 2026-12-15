import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "bun:test";
import { version } from "../../../packages/nitro-blocks/package.json";
import { installationFor } from "./installation";

const source = readFileSync(new URL("../content/docs/installation.mdx", import.meta.url), "utf8");

test("before publication the guide and family commands use the same local archive", () => {
  const { install, prerequisite, installationGuide } = installationFor(false);
  const guide = installationGuide(source);
  assert(guide.includes(install) && guide.includes(prerequisite));
  assert(guide.includes("npm pack"));
  assert(prerequisite.includes("not on npm yet"));
  const file = `./vendor/nitro-blocks-${version}.tgz`;
  assert(install.includes(`npm pkg set "resolutions.nitro-blocks=file:${file}"`));
  assert(
    guide.includes(
      "pnpm install --frozen-lockfile --ignore-scripts --filter nitro-blocks... --filter nitro-blocks-foldable...",
    ),
  );
  assert(install.includes(`bun add ${file} `));
  assert.doesNotMatch(guide, /LocalKit|__KIT_(INSTALL|PREREQUISITE)__/);
});

test("published guides and family commands install from npm without local prerequisites", () => {
  const { install, prerequisite, installationGuide } = installationFor(true);
  const guide = installationGuide(source);
  assert(guide.includes(install) && guide.includes(prerequisite));
  assert(prerequisite.includes("from npm"));
  assert.equal(
    install,
    "bun add nitro-blocks nitro-ui-glass@0.6.1 nitro-links@0.6.1\nbun run nitro-ui prepare",
  );
  assert.doesNotMatch(
    guide,
    /LocalKit|__KIT_|git clone|npm pack|tarball|\.tgz|resolutions|vendor\/|not on npm/i,
  );
});
