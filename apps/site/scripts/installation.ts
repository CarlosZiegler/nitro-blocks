import { npmPublished, packageName } from "../../../packages/registry/distribution.json";
import { version } from "../../../packages/nitroui-kit/package.json";

const archive = `./vendor/${packageName}-${version}.tgz`;
export function installationFor(published: boolean) {
  const install = [
    ...(published
      ? []
      : [
          "mkdir -p vendor",
          `cp ../nitro-ui-sdk/packages/nitroui-kit/${packageName}-${version}.tgz vendor/`,
          `npm pkg set resolutions.${packageName}=file:${archive}`,
        ]),
    `bun add ${published ? packageName : archive} nitro-ui-glass@0.6.1 nitro-links@0.6.1`,
    "bun run nitro-ui prepare",
  ].join("\n");

  const prerequisite = published
    ? "First [install `nitroui-kit`](/docs/installation/#install-the-package) from npm."
    : "**`nitroui-kit` is not on npm yet.** First [build the GitHub tarball](/docs/installation/#early-access) and [install it with Bun](/docs/installation/#install-the-package). Keep the `resolutions` entry so shadcn resolves the kit locally.";

  function installationGuide(source: string) {
    return source
      .replace(/<LocalKit>\n([\s\S]*?)\n<\/LocalKit>/g, published ? "" : "$1")
      .replaceAll("__KIT_PREREQUISITE__", prerequisite)
      .replace("__KIT_INSTALL__", install);
  }
  return { install, prerequisite, installationGuide };
}

export const { install, prerequisite, installationGuide } = installationFor(npmPublished);
