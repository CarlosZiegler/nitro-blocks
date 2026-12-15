import { npmPublished, packageName } from "../../../packages/registry/distribution.json";
import { version } from "../../../packages/nitroui-kit/package.json";

const archive = `./vendor/${packageName}-${version}.tgz`;
export const install = [
  ...(npmPublished ? [] : [
    "mkdir -p vendor",
    `cp ../nitro-ui-sdk/packages/nitroui-kit/${packageName}-${version}.tgz vendor/`,
    `npm pkg set resolutions.${packageName}=file:${archive}`,
  ]),
  `bun add ${npmPublished ? packageName : archive} nitro-ui-glass@0.6.1 nitro-links@0.6.1`,
  "bun run nitro-ui prepare",
].join("\n");

export const prerequisite = npmPublished
  ? "First [install `nitroui-kit`](/docs/installation/#install-the-package) from npm."
  : "**`nitroui-kit` is not on npm yet.** First [build the GitHub tarball](/docs/installation/#early-access) and [install it with Bun](/docs/installation/#install-the-package). Keep the `resolutions` entry so shadcn resolves the kit locally.";

export function installationGuide(source: string) {
  return source
    .replace(/<LocalKit>\n([\s\S]*?)\n<\/LocalKit>/g, npmPublished ? "" : "$1")
    .replaceAll("__KIT_PREREQUISITE__", prerequisite)
    .replace("__KIT_INSTALL__", install);
}
