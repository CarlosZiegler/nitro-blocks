import { readdir, writeFile } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import { configFilename, parseConfig } from "./config.ts";
import { ShipError, hasErrorCode } from "./errors.ts";
import { exists, writeAtomic } from "./files.ts";
import { readGradleProject } from "./gradle-project.ts";
import type { ShipConfig } from "./types.ts";
import { readXcodeProject } from "./xcode-project.ts";

export async function detectConfig(root: string): Promise<ShipConfig> {
  const xcode = await detectProject(root);
  const ios = xcode ? await readXcodeProject(root, { project: xcode }) : undefined;
  const android = (await exists(join(root, "android", "gradlew")))
    ? await readGradleProject(root, { projectDir: "android" })
    : undefined;
  if (!ios && !android) {
    throw new ShipError(
      "PROJECT",
      "No native app found. Run nitro-ship init beside the ios/ or android/ directory.",
    );
  }

  return parseConfig({
    app: { name: ios?.name ?? basename(root), version: ios?.version ?? android?.version },
    ...(ios && {
      ios: {
        project: xcode,
        scheme: ios.scheme,
        bundleIdentifier: ios.bundleIdentifier,
        ...(ios.teamId && { teamId: ios.teamId }),
        ...(ios.configuration !== "Release" && { configuration: ios.configuration }),
      },
    }),
    ...(android && { android: { projectDir: "android", applicationId: android.applicationId } }),
    profiles: {
      development: { distribution: "simulator" },
      preview: { distribution: "internal" },
      production: { distribution: "store" },
    },
  });
}

export async function init(
  root: string,
  { force, dryRun }: { force: boolean; dryRun: boolean },
): Promise<ShipConfig> {
  const path = join(root, configFilename);
  if (!force && (await exists(path))) {
    throw new ShipError("CONFIG", `${configFilename} already exists. Pass --force to replace it.`);
  }
  const config = await detectConfig(root);
  if (dryRun) return config;

  try {
    const source = `${JSON.stringify(config, null, 2)}\n`;
    if (force) await writeAtomic(path, source, 0o644);
    else await writeFile(path, source, { flag: "wx" });
  } catch (error) {
    if (hasErrorCode(error, "EEXIST")) {
      throw new ShipError(
        "CONFIG",
        `${configFilename} already exists. Pass --force to replace it.`,
      );
    }
    throw new ShipError("CONFIG", `Cannot write ${path}. Check the app directory permissions.`);
  }
  return config;
}

async function detectProject(root: string): Promise<string | undefined> {
  for (const directory of [join(root, "ios"), root]) {
    const entries = await readdir(directory, { withFileTypes: true }).catch((error: unknown) => {
      if (hasErrorCode(error, "ENOENT")) return [];
      throw error;
    });
    const projects = entries.filter(
      (entry) => entry.isDirectory() && entry.name.endsWith(".xcodeproj"),
    );
    const workspaces = entries.filter(
      (entry) => entry.isDirectory() && entry.name.endsWith(".xcworkspace"),
    );
    const selected = projects.length ? projects : workspaces;
    if (selected.length > 1) {
      throw new ShipError(
        "PROJECT",
        `Multiple Xcode projects in ${directory}. Create ${configFilename} with the app's ios.project and ios.scheme.`,
      );
    }
    if (selected.length === 1) return relative(root, join(directory, selected[0].name));
  }
}
