import { copyFile, mkdir, mkdtemp, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { BuildResult, Context } from "../core/types.ts";
import { withXcodeKey } from "./auth.ts";
import { IosError, iosConfig, iosVersion, runIos, withIosFileError } from "./shared.ts";
import {
  isBuildNumber,
  pendingBuildNumber,
  projectFix,
  resolveTeamId,
  targetArgs,
} from "./xcode.ts";

function exportOptions(teamId: string, method: "app-store-connect" | "release-testing"): string {
  const storeOptions =
    method === "app-store-connect"
      ? `  <key>uploadSymbols</key><true/>
  <key>manageAppVersionAndBuildNumber</key><false/>
`
      : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key><string>${method}</string>
  <key>signingStyle</key><string>automatic</string>
  <key>teamID</key><string>${teamId}</string>
  <key>destination</key><string>export</string>
${storeOptions}</dict>
</plist>
`;
}

async function copyIpa(exportDir: string, artifactPath: string): Promise<void> {
  const entries = await withIosFileError(
    readdir(exportDir, { withFileTypes: true }),
    "Xcode produced no export directory. Check the archive and signing settings.",
  );
  const files = entries.filter((entry) => entry.isFile() && entry.name.endsWith(".ipa"));
  if (files.length !== 1) {
    throw new IosError(
      "Expected one .ipa from Xcode. Check that the selected scheme archives a single iOS app.",
    );
  }
  const output = dirname(artifactPath);
  const fix =
    "Could not publish the exported .ipa to build/nitro-ship. Check the directory permissions and available space.";
  await withIosFileError(mkdir(output, { recursive: true }), fix);
  const staging = await withIosFileError(mkdtemp(join(output, ".export-")), fix);
  try {
    const stagedIpa = join(staging, files[0].name);
    await withIosFileError(copyFile(join(exportDir, files[0].name), stagedIpa), fix);
    await withIosFileError(rename(stagedIpa, artifactPath), fix);
  } finally {
    await withIosFileError(rm(staging, { recursive: true, force: true }), fix);
  }
}

export async function buildIos(
  ctx: Context,
  { buildNumber }: { buildNumber: string },
): Promise<BuildResult> {
  if (ctx.profile.distribution === "simulator") {
    throw new IosError(
      "An iOS .ipa needs a device distribution profile. Select a TestFlight profile, or use nitro-ui ios for a simulator build.",
    );
  }
  if (iosConfig(ctx).configuration === "Debug") {
    throw new IosError(
      "Use Release or a custom release configuration for ios.configuration. NitroUI creates a development bundle in Debug.",
    );
  }
  const version = iosVersion(ctx);
  if (!isBuildNumber(buildNumber) && !(ctx.dryRun && buildNumber === pendingBuildNumber)) {
    throw new IosError("Use a positive Xcode build number such as 42 or 1.2.3.");
  }

  const teamId = await resolveTeamId(ctx);
  const archive = join(ctx.workDir, "App.xcarchive");
  const exportDir = join(ctx.workDir, "export");
  const plist = join(ctx.workDir, "ExportOptions.plist");
  const internal = ctx.profile.distribution === "internal";
  const method = internal ? "release-testing" : "app-store-connect";
  const artifactName = `ios-${internal ? "internal-" : ""}${version}-${buildNumber}.ipa`;
  const artifactPath = join(ctx.root, "build", "nitro-ship", artifactName);
  const options = { env: ctx.profile.env };

  // The NitroUI Xcode phase generates the iOS Release bundle and its native assets.
  ctx.log.step("Archive iOS with the project's NitroUI Release bundle phase.");
  await withXcodeKey(ctx, async (auth) => {
    await runIos(
      ctx,
      "xcodebuild",
      [
        "archive",
        ...targetArgs(ctx),
        "-archivePath",
        archive,
        `MARKETING_VERSION=${version}`,
        `CURRENT_PROJECT_VERSION=${buildNumber}`,
        `DEVELOPMENT_TEAM=${teamId}`,
        "-allowProvisioningUpdates",
        ...auth,
      ],
      `Check Xcode automatic signing and the NitroUI Bundle JavaScript build phase. ${projectFix}`,
      options,
    );

    if (!ctx.dryRun)
      await withIosFileError(
        writeFile(plist, exportOptions(teamId, method), { mode: 0o600 }),
        "Could not write ExportOptions.plist. Check scratch-directory permissions.",
      );
    ctx.log.step(`Export the archive with Xcode's ${method} method.`);
    await runIos(
      ctx,
      "xcodebuild",
      [
        "-exportArchive",
        "-archivePath",
        archive,
        "-exportPath",
        exportDir,
        "-exportOptionsPlist",
        plist,
        "-allowProvisioningUpdates",
        ...auth,
      ],
      "Check the Apple Developer team, signing permissions and the archive export log.",
      options,
    );
  });
  if (ctx.dryRun) ctx.log.info(`Would copy the exported .ipa to ${artifactPath}`);
  else await copyIpa(exportDir, artifactPath);
  return { platform: "ios", artifactPath, version, buildNumber };
}
