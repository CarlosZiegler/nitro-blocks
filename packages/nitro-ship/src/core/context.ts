import { rmSync } from "node:fs";
import { chmod, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { resolveProfile } from "./config.ts";
import type { Logger, Runner, SecretStore, ShipConfig, Context } from "./types.ts";

export interface ContextOptions {
  root: string;
  config: ShipConfig;
  profileName: string;
  runner: Runner;
  secrets: SecretStore;
  log: Logger;
  dryRun: boolean;
}

export async function withContext<T>(
  options: ContextOptions,
  run: (context: Context) => Promise<T>,
  interrupt?: AbortController,
): Promise<T> {
  const profile = resolveProfile(options.config, options.profileName);
  const workDir = await mkdtemp(join(tmpdir(), "nitro-ship-"));
  function stop(signal: NodeJS.Signals): never {
    interrupt?.abort();
    try {
      rmSync(workDir, { recursive: true, force: true });
    } catch {
      options.log.error(
        `Cannot remove the temporary workspace ${workDir}. Remove it to clear credential files.`,
      );
    }
    process.exit(signal === "SIGINT" ? 130 : 143);
  }
  if (interrupt) {
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
  }
  try {
    await chmod(workDir, 0o700);
    return await run({ ...options, ...profile, root: resolve(options.root), workDir });
  } finally {
    try {
      await rm(workDir, { recursive: true, force: true });
    } finally {
      if (interrupt) {
        process.removeListener("SIGINT", stop);
        process.removeListener("SIGTERM", stop);
      }
    }
  }
}
