import { foldable, npmPublished, packageName } from "../../../packages/registry/distribution.json";
import { version } from "../../../packages/nitro-blocks/package.json";

const archive = `./vendor/${packageName}-${version}.tgz`;
export function installationFor(published: boolean) {
  const install = [
    ...(published
      ? []
      : [
          "mkdir -p vendor",
          `cp ../nitro-blocks/packages/${packageName}/${packageName}-${version}.tgz vendor/`,
          `npm pkg set "resolutions.${packageName}=file:${archive}"`,
        ]),
    `bun add ${published ? packageName : archive} nitro-ui-glass@0.6.1 nitro-links@0.6.1`,
    "bun run nitro-ui prepare",
  ].join("\n");

  const prerequisite = published
    ? `First [install \`${packageName}\`](/docs/installation/#install-the-package) from npm.`
    : `First [build \`${packageName}\` from source](/docs/installation/#from-source) and [install it with Bun](/docs/installation/#install-the-package).`;

  const intro = published
    ? `In your app directory, install [\`${packageName}\` from npm](https://www.npmjs.com/package/${packageName}) and prepare the native modules.`
    : "Run the following commands in your app.";

  function installationGuide(source: string) {
    return source
      .replace(/<LocalKit>\n([\s\S]*?)\n<\/LocalKit>/g, published ? "" : "$1")
      .replaceAll("__KIT_PREREQUISITE__", prerequisite)
      .replace("__KIT_INSTALL_INTRO__", intro)
      .replace("__KIT_INSTALL__", install);
  }
  return { install, prerequisite, installationGuide };
}

export const { install, prerequisite, installationGuide } = installationFor(npmPublished);

/** The foldables guide installs the optional native peer from npm once its first release is verified. */
export function foldableInstallationFor(published: boolean) {
  const install = published
    ? `bun add ${foldable.packageName}`
    : [
        `# Standalone app next to a checkout of ${packageName}`,
        `pnpm add file:../${packageName}/packages/${foldable.packageName}`,
        `# Inside this workspace, use pnpm add '${foldable.packageName}@workspace:*' instead`,
      ].join("\n");
  return {
    install,
    foldableGuide: (source: string) => source.replace("__FOLDABLE_INSTALL__", install),
  };
}

export const { foldableGuide } = foldableInstallationFor(foldable.npmPublished);
