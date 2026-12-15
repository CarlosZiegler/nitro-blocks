import type { Context, IosConfig, RunOptions, RunResult } from "../core/types.ts";
import { marketingVersionPattern } from "../core/version-types.ts";

export class IosError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IosError";
  }
}

export function iosConfig(ctx: Context): IosConfig {
  if (!ctx.ios) throw new IosError("Add an ios configuration to nitro-ship.json.");
  if (!/^[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/.test(ctx.ios.bundleIdentifier)) {
    throw new IosError("Set ios.bundleIdentifier to the app's reverse-DNS bundle ID.");
  }
  return ctx.ios;
}

export function iosVersion(ctx: Context): string {
  const version = ctx.config.app.version;
  if (!marketingVersionPattern.test(version)) {
    throw new IosError(
      "Set app.version in nitro-ship.json to one to three numeric parts, such as 1.0.",
    );
  }
  return version;
}

export function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

export function parseJson(stdout: string, command: string): unknown {
  try {
    return JSON.parse(stdout);
  } catch {
    throw new IosError(
      `${command} returned invalid JSON. Verify the installed tool version and retry.`,
    );
  }
}

export async function runIos(
  ctx: Context,
  command: string,
  args: string[],
  fix: string,
  options: RunOptions = {},
): Promise<RunResult> {
  let result: RunResult;
  try {
    result = await ctx.runner.run(command, args, { cwd: ctx.root, ...options });
  } catch {
    throw new IosError(`Could not run ${command}. ${fix}`);
  }
  if (result.code !== 0) {
    throw new IosError(`${command} exited with code ${result.code}. ${fix}`);
  }
  return result;
}

export function withIosFileError<T>(pending: Promise<T>, fix: string): Promise<T> {
  return pending.catch(() => {
    throw new IosError(fix);
  });
}
