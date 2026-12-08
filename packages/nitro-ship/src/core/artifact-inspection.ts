import { ShipError } from "./errors.ts";
import type { Context, Platform } from "./types.ts";
import type { NativeVersion } from "./version-types.ts";

export async function inspectArtifact(
  ctx: Context,
  platform: Platform,
  path: string,
): Promise<NativeVersion | undefined> {
  const result =
    platform === "ios"
      ? await ctx.runner.run("asc", ["ipa-info", "--path", path, "--output", "json"], {
          quiet: true,
        })
      : await ctx.runner.run("bundletool", ["dump", "manifest", `--bundle=${path}`], {
          quiet: true,
        });
  if (ctx.dryRun) return undefined;
  const tool = platform === "ios" ? "asc ipa-info" : "bundletool dump manifest";
  if (result.code !== 0) {
    throw new ShipError(
      "ARTIFACT",
      `${tool} could not inspect ${path}. Verify that the release artifact is valid.`,
    );
  }

  const metadata = platform === "ios" ? ipaMetadata(result.stdout) : bundleMetadata(result.stdout);
  if (!metadata?.version || !metadata.buildNumber || !metadata.identifier) {
    throw new ShipError(
      "ARTIFACT",
      `${tool} did not return an application ID and version for ${path}. Rebuild the artifact or update the tool.`,
    );
  }
  const expected = platform === "ios" ? ctx.ios?.bundleIdentifier : ctx.android?.applicationId;
  if (expected !== metadata.identifier) {
    throw new ShipError(
      "ARTIFACT",
      `The ${platform} artifact ID ${metadata.identifier} does not match ${expected}. Choose the matching app artifact and profile.`,
    );
  }
  return { version: metadata.version, buildNumber: metadata.buildNumber };
}

interface ArtifactMetadata extends NativeVersion {
  identifier: string;
}

function ipaMetadata(source: string): ArtifactMetadata | undefined {
  try {
    const data: unknown = JSON.parse(source);
    if (!data || typeof data !== "object") return undefined;
    const { bundleId, version, buildNumber } = data as Record<string, unknown>;
    if (
      typeof bundleId === "string" &&
      typeof version === "string" &&
      typeof buildNumber === "string"
    ) {
      return { identifier: bundleId, version, buildNumber };
    }
  } catch {
    return undefined;
  }
}

function bundleMetadata(source: string): ArtifactMetadata | undefined {
  const manifest = source.match(/<manifest\b([^>]+)>/)?.[1];
  if (!manifest) return undefined;
  function attribute(name: string): string {
    return manifest?.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1] ?? "";
  }
  return {
    identifier: attribute("package"),
    version: attribute("android:versionName"),
    buildNumber: attribute("android:versionCode"),
  };
}
