import { inspectArtifact } from "./artifact-inspection.ts";
import { copyFile, mkdir, mkdtemp, readFile, realpath, rm, stat } from "node:fs/promises";
import { basename, isAbsolute, join, resolve } from "node:path";
import { ShipError, hasErrorCode } from "./errors.ts";
import { isInside, writeAtomic } from "./files.ts";
import type { BuildResult, Context, Platform } from "./types.ts";
import { readNativeVersion } from "./version.ts";

interface ArtifactRecord extends BuildResult {
  size: number;
  modified: number;
}

const extension = { ios: ".ipa", android: ".aab" };

function recordPath(ctx: Context, platform: Platform): string {
  return join(ctx.root, ".nitro-ship", "artifacts", ctx.profileName, `${platform}.json`);
}

export async function keepArtifact(ctx: Context, result: BuildResult): Promise<BuildResult> {
  const { platform } = result;
  let artifactPath = resolve(ctx.root, result.artifactPath);
  if (ctx.dryRun) return { ...result, artifactPath };
  const directory = join(ctx.root, ".nitro-ship", "artifacts", ctx.profileName);
  try {
    let details = await stat(artifactPath);
    // A simulator build may return a local .app. Only store artifacts are recorded.
    if (ctx.profile.distribution === "simulator" && details.isDirectory()) {
      if (isInside(await realpath(ctx.workDir), await realpath(artifactPath))) {
        throw new ShipError(
          "ARTIFACT",
          "The simulator build must return an app outside the temporary workspace.",
        );
      }
      return { ...result, artifactPath };
    }
    if (!details.isFile())
      throw new ShipError("ARTIFACT", `The ${platform} build must return an artifact file.`);
    assertExtension(platform, artifactPath);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    if (isInside(await realpath(ctx.workDir), await realpath(artifactPath))) {
      const artifactDirectory = await mkdtemp(join(directory, `${platform}-`));
      const destination = join(artifactDirectory, basename(artifactPath));
      try {
        await copyFile(artifactPath, destination);
      } catch (error) {
        await rm(artifactDirectory, { recursive: true, force: true });
        throw error;
      }
      artifactPath = destination;
      details = await stat(artifactPath);
    }
    const build = { ...result, artifactPath };
    const record = { ...build, size: details.size, modified: details.mtimeMs };
    await writeAtomic(recordPath(ctx, platform), `${JSON.stringify(record, null, 2)}\n`, 0o600);
    return build;
  } catch (error) {
    if (error instanceof ShipError) throw error;
    throw new ShipError(
      "ARTIFACT",
      `Cannot keep the ${platform} artifact at ${artifactPath}. Check the build output and .nitro-ship directory permissions.`,
      { cause: error },
    );
  }
}

export async function findArtifact(
  ctx: Context,
  platform: Platform,
  path?: string,
): Promise<BuildResult> {
  const record = path === undefined ? await readRecord(ctx, platform) : undefined;
  const artifactPath =
    path === undefined
      ? (record?.artifactPath ??
        (ctx.dryRun ? join(ctx.root, ".nitro-ship", `<build>${extension[platform]}`) : undefined))
      : resolve(ctx.root, path);
  if (!artifactPath) {
    throw new ShipError(
      "ARTIFACT",
      `No ${platform} build recorded for ${ctx.profileName}. Run build or pass --path to an artifact.`,
    );
  }

  assertExtension(platform, artifactPath);
  const recorded = record?.artifactPath === artifactPath ? record : undefined;
  if (!ctx.dryRun) {
    const details = await stat(artifactPath).catch(() => undefined);
    if (!details?.isFile()) {
      throw new ShipError(
        "ARTIFACT",
        `Cannot find ${artifactPath}. Run build or pass --path to an artifact file.`,
      );
    }
    if (recorded && (details.size !== recorded.size || details.mtimeMs !== recorded.modified)) {
      throw new ShipError(
        "ARTIFACT",
        `${artifactPath} changed since it was recorded. Run build again or use a different artifact path.`,
      );
    }
  }
  if (recorded) {
    const { version, buildNumber } = recorded;
    return { platform, artifactPath, version, buildNumber };
  }
  const inspected = await inspectArtifact(ctx, platform, artifactPath);
  const version = inspected ?? (await readNativeVersion(ctx, platform));
  return { platform, artifactPath, ...version };
}

async function readRecord(ctx: Context, platform: Platform): Promise<ArtifactRecord | undefined> {
  const path = recordPath(ctx, platform);
  try {
    const data: unknown = JSON.parse(await readFile(path, "utf8"));
    if (isArtifactRecord(data, platform)) return data;
  } catch (error) {
    if (hasErrorCode(error, "ENOENT")) return undefined;
  }
  throw new ShipError(
    "ARTIFACT",
    `Cannot read the ${platform} build record at ${path}. Rebuild to replace it.`,
  );
}

function isArtifactRecord(value: unknown, platform: Platform): value is ArtifactRecord {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<ArtifactRecord>;
  return (
    data.platform === platform &&
    typeof data.artifactPath === "string" &&
    isAbsolute(data.artifactPath) &&
    typeof data.version === "string" &&
    typeof data.buildNumber === "string" &&
    Number.isFinite(data.size) &&
    Number.isFinite(data.modified)
  );
}

function assertExtension(platform: Platform, path: string): void {
  if (!path.toLowerCase().endsWith(extension[platform])) {
    throw new ShipError("ARTIFACT", `Pass a ${extension[platform]} file for ${platform}.`);
  }
}
