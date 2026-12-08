import { constants } from "node:fs";
import { access, realpath, stat } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import type { AndroidConfig, Context, RunOptions, SecretRef } from "../core/types.ts";

export class AndroidShipError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "AndroidShipError";
    this.code = code;
  }
}

export function androidConfig(ctx: Context): AndroidConfig {
  if (!ctx.android || !/^[a-zA-Z][\w]*(?:\.[a-zA-Z][\w]*)+$/.test(ctx.android.applicationId)) {
    throw new AndroidShipError(
      "ANDROID_CONFIG",
      "Set a valid android.applicationId in nitro-ship.json.",
    );
  }
  return ctx.android;
}

export async function runAndroid(
  ctx: Context,
  command: string,
  args: string[],
  options: RunOptions,
  failure: string,
): Promise<void> {
  const result = await ctx.runner.run(command, args, options).catch(() => undefined);
  if (!result || result.code !== 0) {
    const status = result ? ` (exit ${result.code})` : "";
    throw new AndroidShipError("ANDROID_COMMAND", `${failure}${status}.`);
  }
}

export async function readSecret(ctx: Context, ref: SecretRef, label: string): Promise<string> {
  const value = await ctx.secrets.get(ref).catch(() => "");
  if (!value) {
    throw new AndroidShipError("ANDROID_SECRET", `Configure a readable ${label} secret reference.`);
  }
  return value;
}

export async function isFile(path: string, mode = constants.R_OK): Promise<boolean> {
  try {
    await access(path, mode);
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

export async function isDirectory(path: string): Promise<boolean> {
  return (await stat(path).catch(() => undefined))?.isDirectory() ?? false;
}

async function canonicalDestination(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return resolve(await canonicalDestination(dirname(path)), relative(dirname(path), path));
  }
}

export async function outsideRepo(ctx: Context, path: string, label: string): Promise<string> {
  if (!isAbsolute(path)) {
    throw new AndroidShipError(
      "ANDROID_SECRET_PATH",
      `Use an absolute path outside the repository for ${label}.`,
    );
  }
  const canonical = await canonicalDestination(path).catch(() => "");
  if (!canonical) {
    throw new AndroidShipError(
      "ANDROID_SECRET_PATH",
      `Provide an accessible external path for ${label}.`,
    );
  }
  const appRoot = await realpath(ctx.root);
  let candidate = appRoot;
  let repo = appRoot;
  while (true) {
    if (await stat(resolve(candidate, ".git")).catch(() => undefined)) {
      repo = candidate;
      break;
    }
    const parent = dirname(candidate);
    if (candidate === parent) break;
    candidate = parent;
  }
  const fromRepo = relative(repo, canonical);
  if (fromRepo !== ".." && !fromRepo.startsWith(`..${sep}`) && !isAbsolute(fromRepo)) {
    throw new AndroidShipError("ANDROID_SECRET_PATH", `Move ${label} outside the repository.`);
  }
  return canonical;
}

export function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
