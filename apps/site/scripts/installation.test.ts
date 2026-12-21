import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "bun:test";
import { version } from "../../../packages/nitro-blocks/package.json";
import { version as foldableVersion } from "../../../packages/nitro-blocks-foldable/package.json";
import { foldable } from "../../../packages/registry/distribution.json";
import { foldableInstallationFor, installationFor } from "./installation";

const source = readFileSync(new URL("../content/docs/installation.mdx", import.meta.url), "utf8");
const foldables = readFileSync(new URL("../content/docs/foldables.mdx", import.meta.url), "utf8");
const foldableReadme = readFileSync(
  new URL("../../../packages/nitro-blocks-foldable/README.md", import.meta.url),
  "utf8",
);

test("source builds use the same local archive in the guide and family commands", () => {
  const { install, prerequisite, installationGuide } = installationFor(false);
  const guide = installationGuide(source);
  assert(guide.includes(install) && guide.includes(prerequisite));
  assert(guide.includes("npm pack"));
  assert(prerequisite.includes("#from-source"));
  assert(guide.includes("[#from-source]"));
  const file = `./vendor/nitro-blocks-${version}.tgz`;
  assert(install.includes(`npm pkg set "resolutions.nitro-blocks=file:${file}"`));
  assert(
    guide.includes(
      "pnpm install --frozen-lockfile --ignore-scripts --filter nitro-blocks... --filter nitro-blocks-foldable...",
    ),
  );
  assert(install.includes(`bun add ${file} `));
  assert.doesNotMatch(guide, /LocalKit|__KIT_(INSTALL|INSTALL_INTRO|PREREQUISITE)__|npmjs\.com/);
});

test("published guides and family commands install from npm without local prerequisites", () => {
  const { install, prerequisite, installationGuide } = installationFor(true);
  const guide = installationGuide(source);
  assert(guide.includes(install) && guide.includes(prerequisite));
  assert(prerequisite.includes("from npm"));
  assert(guide.includes("https://www.npmjs.com/package/nitro-blocks"));
  assert.equal(
    install,
    "bun add nitro-blocks nitro-ui-glass@0.6.1 nitro-links@0.6.1\nbun run nitro-ui prepare",
  );
  assert.doesNotMatch(
    guide,
    /LocalKit|__KIT_|#early-access|#from-source|git clone|npm pack|tarball|\.tgz|resolutions|vendor\/|not on npm/i,
  );
});

test("the foldables guide packs the native peer in a checkout until its npm release", () => {
  assert(foldables.includes("```bash\n__FOLDABLE_INSTALL__\n```"));
  const { install, foldableGuide } = foldableInstallationFor(false);
  const tarball = `nitro-blocks-foldable-${foldableVersion}.tgz`;
  // `npm pack` runs prepack, which generates the gitignored bindings; a `file:` directory install does not.
  assert.equal(
    install,
    [
      "# Build and pack the module in a checkout of nitro-blocks next to your app",
      "(cd ../nitro-blocks && pnpm install --frozen-lockfile --ignore-scripts --filter nitro-blocks-foldable... && cd packages/nitro-blocks-foldable && npm pack)",
      "mkdir -p vendor",
      `cp ../nitro-blocks/packages/nitro-blocks-foldable/${tarball} vendor/`,
      `bun add ./vendor/${tarball}`,
    ].join("\n"),
  );
  const local = foldableGuide(foldables);
  assert(local.includes("```bash\n" + install + "\n```"));
  assert.doesNotMatch(local, /__FOLDABLE_INSTALL__|bun add nitro-blocks-foldable|file:/);
  const published = foldableInstallationFor(true);
  assert.equal(published.install, "bun add nitro-blocks-foldable");
  const guide = published.foldableGuide(foldables);
  assert(guide.includes("```bash\nbun add nitro-blocks-foldable\n```"));
  assert.doesNotMatch(guide, /__FOLDABLE_INSTALL__|file:|workspace:|vendor\/|npm pack/);
});

test("the foldables guide marks the module in progress until its npm release", () => {
  if (foldable.npmPublished) return;
  assert(foldables.includes("In progress: `nitro-blocks-foldable` is not on npm yet"));
  assert(foldables.includes("## Install [#install]\n\n<Callout kind=\"note\">\n\n`nitro-blocks-foldable` is not on npm yet."));
});

// The README is packed into the first release, so it must stay true before and after publishing.
test("the foldable README is in progress without claiming an npm status", () => {
  assert(foldableReadme.includes("> **In progress.** The API may change"));
  assert.doesNotMatch(foldableReadme, /not (?:on|published (?:on|to)) npm/i);
});

test("the foldable README shows the npm and checkout install blocks of the foldables guide", () => {
  for (const published of [true, false]) {
    const { install } = foldableInstallationFor(published);
    assert(foldableReadme.includes("```sh\n" + install + "\n```"), `published: ${published}`);
  }
});
