import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { configFilename } from "./config.ts";
import { ShipError } from "./errors.ts";
import { writeAtomic } from "./files.ts";
import { readGradleProject } from "./gradle-project.ts";
import type { ProjectEdit } from "./native-text.ts";
import type { Context, Platform } from "./types.ts";
import { marketingVersionPattern } from "./version-types.ts";
import type { NativeVersion, VersionUpdate } from "./version-types.ts";
import { readXcodeProject } from "./xcode-project.ts";

export type { NativeVersion, VersionUpdate } from "./version-types.ts";

export async function readNativeVersion(ctx: Context, platform: Platform): Promise<NativeVersion> {
  const { version, buildNumber } = await nativeProject(ctx, platform);
  return { version, buildNumber };
}

export async function version(
  ctx: Context,
  update: VersionUpdate,
): Promise<Partial<Record<Platform, NativeVersion>>> {
  const platforms: Platform[] = [];
  if (ctx.ios) platforms.push("ios");
  if (ctx.android) platforms.push("android");
  if (!platforms.length)
    throw new ShipError("PROJECT", "Configure an iOS or Android project in nitro-ship.json.");

  validateUpdate(update, platforms.includes("android"));
  const projects = await Promise.all(platforms.map((platform) => nativeProject(ctx, platform)));
  if ((update.version || update.buildNumber) && !ctx.dryRun) {
    const changes = projects.map((project) => project.edit(update));
    if (update.version && update.version !== ctx.config.app.version) {
      const path = join(ctx.root, configFilename);
      const source = await readFile(path, "utf8");
      const config = { ...ctx.config, app: { ...ctx.config.app, version: update.version } };
      changes.push({ path, source, updated: `${JSON.stringify(config, null, 2)}\n` });
    }
    await writeEdits(changes);
  }

  return Object.fromEntries(
    platforms.map((platform, index) => [
      platform,
      {
        version: update.version ?? projects[index].version,
        buildNumber: update.buildNumber ?? projects[index].buildNumber,
      },
    ]),
  );
}

function validateUpdate(update: VersionUpdate, android: boolean): void {
  if (update.version !== undefined && !marketingVersionPattern.test(update.version)) {
    throw new ShipError("USAGE", "Pass a marketing version with one to three numeric parts, such as --set 1.0.");
  }
  if (
    update.buildNumber !== undefined &&
    (!/^[1-9]\d*$/.test(update.buildNumber) ||
      (android && Number(update.buildNumber) > 2_100_000_000))
  ) {
    throw new ShipError(
      "USAGE",
      android
        ? "Pass a positive integer up to 2100000000 as --build for Android."
        : "Pass a positive integer as --build.",
    );
  }
}

async function nativeProject(ctx: Context, platform: Platform) {
  if (platform === "ios" && ctx.ios) return readXcodeProject(ctx.root, ctx.ios);
  if (platform === "android" && ctx.android) return readGradleProject(ctx.root, ctx.android);
  throw new ShipError(
    "CONFIG",
    `Add ${platform} configuration to nitro-ship.json for profile ${ctx.profileName}.`,
  );
}

async function writeEdits(edits: ProjectEdit[]): Promise<void> {
  const prepared = await Promise.all(
    edits
      .filter((edit) => edit.source !== edit.updated)
      .map(async (edit) => {
        const current = await readFile(edit.path, "utf8");
        if (current !== edit.source) {
          throw new ShipError(
            "PROJECT",
            `${edit.path} changed during version detection. Run the version command again.`,
          );
        }
        const { mode } = await stat(edit.path);
        return { ...edit, mode: mode & 0o777 };
      }),
  );
  const committed: typeof prepared = [];
  try {
    for (const edit of prepared) {
      await writeAtomic(edit.path, edit.updated, edit.mode);
      committed.push(edit);
    }
  } catch (error) {
    const rolledBack = await Promise.allSettled(
      committed.map(async (edit) => {
        if ((await readFile(edit.path, "utf8")) === edit.updated) {
          await writeAtomic(edit.path, edit.source, edit.mode);
        }
      }),
    );
    const failed = rolledBack.flatMap((result, index) =>
      result.status === "rejected" ? [committed[index].path] : [],
    );
    const fix = failed.length
      ? `Check and restore versions in ${failed.join(", ")}.`
      : "Check the native project permissions and retry.";
    throw new ShipError("PROJECT", `Cannot update native versions. ${fix}`, { cause: error });
  }
}
