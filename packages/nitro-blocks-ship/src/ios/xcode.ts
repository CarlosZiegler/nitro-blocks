import { extname, resolve } from "node:path";
import type { Context } from "../core/types.ts";
import { IosError, iosConfig, record, runIos } from "./shared.ts";

export const signingFix =
  "Set ios.teamId in nitro-ship.json or select your Apple Developer team in the Xcode project's signing settings.";
export const projectFix =
  "Check ios.project and ios.scheme in nitro-ship.json. Install app dependencies and share the app's Xcode scheme.";
export const pendingBuildNumber = "<ios-build-number>";

export function containerArgs(ctx: Context): string[] {
  const project = resolve(ctx.root, iosConfig(ctx).project);
  switch (extname(project)) {
    case ".xcodeproj":
      return ["-project", project];
    case ".xcworkspace":
      return ["-workspace", project];
    default:
      throw new IosError("Set ios.project to a .xcodeproj or .xcworkspace in nitro-ship.json.");
  }
}

export function targetArgs(ctx: Context): string[] {
  const ios = iosConfig(ctx);
  return [
    ...containerArgs(ctx),
    "-scheme",
    ios.scheme,
    "-configuration",
    ios.configuration ?? "Release",
    "-destination",
    "generic/platform=iOS",
  ];
}

export function parseXcodeJson(stdout: string, command: string): unknown {
  // Xcode can print SwiftPM diagnostics, including brackets, before the JSON.
  for (const { index } of stdout.matchAll(/[\[{]/g)) {
    try {
      return JSON.parse(stdout.slice(index));
    } catch {
      // Try the next possible start of the payload.
    }
  }
  throw new IosError(
    `xcodebuild ${command} returned invalid JSON. Verify the installed Xcode version and retry.`,
  );
}

export async function buildSetting(ctx: Context, name: string): Promise<string | undefined> {
  const result = await runIos(
    ctx,
    "xcodebuild",
    [...targetArgs(ctx), "-skipPackageUpdates", "-showBuildSettings", "-json"],
    projectFix,
    { quiet: true, env: ctx.profile.env },
  );
  if (ctx.dryRun) return undefined;
  const entries = parseXcodeJson(result.stdout, "-showBuildSettings");
  if (!Array.isArray(entries))
    throw new IosError(`Xcode returned no build settings. ${projectFix}`);
  const settings = entries.map((entry: unknown) => record(record(entry)?.buildSettings));
  const app = settings.find(
    (entry) => entry?.PRODUCT_BUNDLE_IDENTIFIER === iosConfig(ctx).bundleIdentifier,
  );
  if (!app) {
    throw new IosError(
      "The selected Xcode scheme has no target with ios.bundleIdentifier. Check the bundle ID and scheme in nitro-ship.json.",
    );
  }
  const value = app[name];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export async function resolveTeamId(ctx: Context): Promise<string> {
  const teamId = iosConfig(ctx).teamId ?? (await buildSetting(ctx, "DEVELOPMENT_TEAM"));
  if (ctx.dryRun && !teamId) return "<ios-team-id>";
  if (!teamId || !/^[A-Z0-9]{10}$/.test(teamId)) {
    throw new IosError(`An Apple Developer team ID is required. ${signingFix}`);
  }
  return teamId;
}

export function isBuildNumber(value: unknown): value is string {
  return typeof value === "string" && /^\d+(?:\.\d+){0,2}$/.test(value) && /[1-9]/.test(value);
}

export async function projectBuildNumber(ctx: Context): Promise<string> {
  const value = await buildSetting(ctx, "CURRENT_PROJECT_VERSION");
  if (ctx.dryRun) return pendingBuildNumber;
  if (!isBuildNumber(value)) {
    throw new IosError(
      "Set CURRENT_PROJECT_VERSION to a positive build number in the Xcode app target.",
    );
  }
  return value;
}
