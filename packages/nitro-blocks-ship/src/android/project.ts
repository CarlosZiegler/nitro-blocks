import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import type { Context } from "../core/types.ts";
import { androidConfig, AndroidShipError, isFile } from "./shared.ts";

export const maxVersionCode = 2_100_000_000;

export function versionCode(value: unknown): number | undefined {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value))) return;
  const code = Number(value);
  return Number.isSafeInteger(code) && code > 0 && code <= maxVersionCode ? code : undefined;
}

export function androidProject(ctx: Context) {
  const config = androidConfig(ctx);
  const module = (config.module ?? "app").replace(/^:/, "");
  const segments = module.split(":");
  if (segments.some((segment) => !/^[\w-]+$/.test(segment))) {
    throw new AndroidShipError(
      "ANDROID_MODULE",
      "Set android.module to a Gradle project path, such as app or :mobile:app.",
    );
  }
  const root = resolve(ctx.root, config.projectDir);
  return { root, modulePath: `:${module}`, moduleDir: join(root, ...segments) };
}

export async function moduleBuildFile(ctx: Context): Promise<string> {
  const { moduleDir } = androidProject(ctx);
  for (const name of ["build.gradle.kts", "build.gradle"]) {
    const path = join(moduleDir, name);
    if (await isFile(path)) {
      return (await readFile(path, "utf8")).replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
    }
  }
  throw new AndroidShipError(
    "ANDROID_GRADLE_FILE",
    "Locate the Android module build file and update android.projectDir and android.module.",
  );
}

export async function gradleVersionCode(ctx: Context): Promise<string> {
  const script = await moduleBuildFile(ctx);
  const code = versionCode(
    script.match(/^\s*versionCode\s*(?:=\s*|\s+)(\d+)\s*(?:;|\/\/|$)/m)?.[1],
  );
  if (code === undefined) {
    throw new AndroidShipError(
      "ANDROID_VERSION",
      "Set a literal versionCode in the Android module's defaultConfig.",
    );
  }
  return String(code);
}

export function androidSdk(ctx: Context): string {
  return (
    ctx.profile.env?.ANDROID_HOME ||
    ctx.profile.env?.ANDROID_SDK_ROOT ||
    process.env.ANDROID_HOME ||
    process.env.ANDROID_SDK_ROOT ||
    join(homedir(), "Library", "Android", "sdk")
  );
}
