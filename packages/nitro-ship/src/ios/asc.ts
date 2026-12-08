import { mkdir, mkdtemp, stat, writeFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import type {
  BuildResult,
  Context,
  RunOptions,
  RunResult,
  SecretRef,
  SubmitOptions,
  SubmitResult,
} from "../core/types.ts";
import { readPrivateKey } from "./auth.ts";
import {
  IosError,
  iosConfig,
  iosVersion,
  parseJson,
  record,
  runIos,
  withIosFileError,
} from "./shared.ts";
import { isBuildNumber, pendingBuildNumber, projectBuildNumber } from "./xcode.ts";

const appFix =
  "Create the app in App Store Connect and verify the configured bundle ID and the API key's app access.";
const missingAppId = "<app-store-connect-app-id>";
const json = ["--output", "json"];

export type RunAsc = (args: string[], fix: string) => Promise<RunResult>;

export async function ascRunner(ctx: Context): Promise<RunAsc> {
  const options = await ascOptions(ctx);
  return (args, fix) => runIos(ctx, "asc", args, fix, options);
}

/** Quiet run options that authenticate asc with the configured key, or its own profile when absent. */
export async function ascOptions(ctx: Context): Promise<RunOptions> {
  const key = iosConfig(ctx).appStoreConnect?.apiKey;
  const options: RunOptions = { quiet: true };
  if (key) {
    options.env = {
      ASC_PROFILE: "",
      ASC_BYPASS_KEYCHAIN: "",
      ASC_BEARER_TOKEN: "",
      ASC_BEARER_TOKEN_COMMAND: "",
      ASC_PRIVATE_KEY_B64: "",
      ASC_PRIVATE_KEY: "",
      ASC_KEY_TYPE: key.issuerId ? "team" : "individual",
      ASC_KEY_ID: key.keyId,
      ASC_ISSUER_ID: key.issuerId ?? "",
      // asc reads the .p8 from this path. The key itself never enters argv or the environment.
      ASC_PRIVATE_KEY_PATH: await ascKeyFile(ctx, key.privateKey),
    };
  }
  return options;
}

const keyFiles = new WeakMap<Context, Promise<string>>();

/**
 * Writes the .p8 once per run to a 0600 file in a 0700 directory under the run's scratch
 * directory. withContext removes the scratch directory in its finally block and on SIGINT/SIGTERM.
 */
function ascKeyFile(ctx: Context, ref: SecretRef): Promise<string> {
  if (ctx.dryRun) return Promise.resolve(join(ctx.workDir, "asc-key-<temporary>", "AuthKey.p8"));
  let pending = keyFiles.get(ctx);
  if (!pending) {
    pending = (async () => {
      const value = await readPrivateKey(ctx, ref);
      const fix = "Could not write the temporary asc key file. Check scratch-directory permissions.";
      await withIosFileError(mkdir(ctx.workDir, { recursive: true, mode: 0o700 }), fix);
      const directory = await withIosFileError(mkdtemp(join(ctx.workDir, "asc-key-")), fix);
      const path = join(directory, "AuthKey.p8");
      await withIosFileError(writeFile(path, value, { mode: 0o600, flag: "wx" }), fix);
      return path;
    })();
    pending.catch(() => keyFiles.delete(ctx));
    keyFiles.set(ctx, pending);
  }
  return pending;
}

export async function appId(ctx: Context, asc: RunAsc, verify = false): Promise<string> {
  const ios = iosConfig(ctx);
  const configuredId = ios.appStoreConnect?.appId;
  if (configuredId && !/^\d+$/.test(configuredId)) {
    throw new IosError(
      "Set ios.appStoreConnect.appId to the numeric Apple ID shown in App Store Connect.",
    );
  }
  if (configuredId && !verify) return configuredId;

  const result = await asc(["apps", "list", "--bundle-id", ios.bundleIdentifier, ...json], appFix);
  if (ctx.dryRun) return configuredId ?? missingAppId;
  const apps = record(parseJson(result.stdout, "asc apps list"))?.data;
  if (!Array.isArray(apps)) throw new IosError(`asc returned an unexpected app list. ${appFix}`);
  const matches = apps
    .map(record)
    .filter((app) => record(app?.attributes)?.bundleId === ios.bundleIdentifier);
  const id = matches[0]?.id;
  if (matches.length !== 1 || typeof id !== "string" || !/^\d+$/.test(id)) {
    throw new IosError(`Expected one app for ${ios.bundleIdentifier}. ${appFix}`);
  }
  if (configuredId && configuredId !== id) {
    throw new IosError(
      "ios.appStoreConnect.appId points to a different app. Set it to the Apple ID for ios.bundleIdentifier.",
    );
  }
  return id;
}

export async function nextBuildNumber(ctx: Context): Promise<string> {
  if (!(ctx.profile.autoIncrement ?? ctx.profile.distribution === "store"))
    return projectBuildNumber(ctx);
  const version = iosVersion(ctx);
  const asc = await ascRunner(ctx);
  const id = await appId(ctx, asc);
  const result = await asc(
    [
      "builds",
      "next-build-number",
      "--app",
      id,
      "--version",
      version,
      "--platform",
      "IOS",
      "--processing-state",
      "all",
      ...json,
    ],
    "Check App Store Connect access with nitro-ship doctor --platform ios before retrying build number allocation.",
  );
  if (ctx.dryRun) return pendingBuildNumber;
  const selection = record(parseJson(result.stdout, "asc builds next-build-number"));
  if (selection?.latestObservedBuildNumber === null) return projectBuildNumber(ctx);
  if (
    !isBuildNumber(selection?.latestObservedBuildNumber) ||
    !isBuildNumber(selection.nextBuildNumber)
  ) {
    throw new IosError(
      "asc returned no usable next build number. Verify the asc version and the existing iOS build numbers in App Store Connect.",
    );
  }
  return selection.nextBuildNumber;
}

export async function submitIos(
  ctx: Context,
  artifact: BuildResult,
  { skipWait = false }: SubmitOptions = {},
): Promise<SubmitResult> {
  if (artifact.platform !== "ios" || extname(artifact.artifactPath) !== ".ipa") {
    throw new IosError("Pass an exported iOS .ipa to nitro-ship submit --platform ios.");
  }
  if (ctx.profile.distribution !== "store") {
    return {
      platform: "ios",
      message: "Skipped TestFlight submission. Use an iOS store profile to build and upload a TestFlight IPA.",
    };
  }
  const ipa = resolve(ctx.root, artifact.artifactPath);
  if (!ctx.dryRun && !(await stat(ipa).catch(() => undefined))?.isFile()) {
    throw new IosError(
      "The .ipa is missing or unreadable. Run nitro-ship build --platform ios or pass --path to an exported .ipa.",
    );
  }
  const groups =
    iosConfig(ctx).appStoreConnect?.testflightGroups?.map((group) => group.trim()) ?? [];
  if (!skipWait && groups.some((group) => !group || group.includes(","))) {
    throw new IosError(
      "List each TestFlight group separately in ios.appStoreConnect.testflightGroups. Use group IDs for names that contain commas.",
    );
  }

  const exportFix =
    "TestFlight requires an App Store Connect IPA. Export the build with an iOS store profile.";
  const inspection = await runIos(
    ctx,
    "asc",
    ["ipa-info", "--path", ipa, "--include-profile", ...json],
    exportFix,
    { quiet: true },
  );
  if (!ctx.dryRun) {
    const metadata = record(parseJson(inspection.stdout, "asc ipa-info"));
    if (record(metadata?.profile)?.profileType !== "app-store") throw new IosError(exportFix);
  }

  const asc = await ascRunner(ctx);
  const id = await appId(ctx, asc);
  const url =
    id === missingAppId ? undefined : `https://appstoreconnect.apple.com/apps/${id}/testflight/ios`;
  ctx.log.step(
    skipWait
      ? "Upload the .ipa to App Store Connect."
      : "Upload the .ipa and wait for Apple to process it.",
  );
  // asc reads the version and build number from the IPA, including for submit --path.
  const upload = await asc(
    [
      "builds",
      "upload",
      "--app",
      id,
      "--ipa",
      ipa,
      "--platform",
      "IOS",
      ...(skipWait ? [] : ["--wait"]),
      ...json,
    ],
    "Check TestFlight for an existing upload before retrying. Verify your API key permissions and inspect Apple's processing status.",
  );

  if (!skipWait) {
    const build = ctx.dryRun
      ? "<testflight-build-id>"
      : record(parseJson(upload.stdout, "asc builds upload"))?.buildId;
    if (typeof build !== "string" || (!ctx.dryRun && !/^[a-z0-9-]+$/i.test(build))) {
      throw new IosError(
        "asc returned no processed build ID. Find the upload in TestFlight before retrying.",
      );
    }
    if (groups.length) {
      const groupList = groups.join(",");
      const groupArg = groupList.startsWith("@") ? `@${groupList}` : groupList;
      await asc(
        ["builds", "add-groups", "--build-id", build, "--group", groupArg, "--skip-internal", ...json],
        `Check the TestFlight group IDs or names and build eligibility, then retry group assignment for build ${build}.`,
      );
    }
  }

  return {
    platform: "ios",
    message: ctx.dryRun
      ? "Planned App Store Connect submission."
      : skipWait
        ? "Uploaded to App Store Connect. Check TestFlight for processing and assign groups when the build is ready."
        : groups.length
          ? "Processed and available in TestFlight. Requested assignment to configured external groups."
          : "Processed and available in TestFlight.",
    url,
  };
}
