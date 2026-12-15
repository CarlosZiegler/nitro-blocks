import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Output } from "../../src/core/logger.ts";
import type {
  Logger,
  RunOptions,
  Runner,
  RunResult,
  SecretRef,
  SecretStore,
} from "../../src/core/types.ts";

export const exampleRoot = fileURLToPath(new URL("../../../../apps/example", import.meta.url));

export function testGit(root: string) {
  const run = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  run("init", "--quiet");
  return {
    run,
    commit(subject: string, date?: string) {
      run("add", "--all");
      execFileSync("git", [
        "-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false",
        "commit", "--quiet", "-m", subject,
      ], {
        cwd: root,
        env: date ? { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : process.env,
      });
    },
  };
}

export async function inTemp<T>(run: (root: string) => Promise<T>): Promise<T> {
  const root = await mkdtemp(join(tmpdir(), "nitro-ship-core-test-"));
  try {
    return await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

export async function copyNativeProjects(root: string): Promise<void> {
  for (const path of [
    "ios/NitroUI.xcodeproj/project.pbxproj",
    "ios/NitroUI.xcodeproj/xcshareddata/xcschemes/NitroUI.xcscheme",
    "android/app/build.gradle.kts",
    "android/gradlew",
  ]) {
    const destination = join(root, path);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(join(exampleRoot, path), destination);
  }
  const bin = join(root, "node_modules", ".bin");
  await mkdir(bin, { recursive: true });
  await writeFile(join(bin, "nitro-ui"), "#!/bin/sh\nexit 99\n", { mode: 0o700 });
}

export function fakeRunner(responses: Partial<RunResult>[] = []) {
  const calls: { command: string; args: string[]; options?: RunOptions }[] = [];
  const runner: Runner = {
    async run(command, args, options) {
      calls.push({ command, args, options });
      return { code: 0, stdout: "", stderr: "", ...responses.shift() };
    },
  };
  return { runner, calls };
}

export function fakeSecrets(): SecretStore {
  const values = new Map<string, string>();
  function key(ref: SecretRef): string {
    return JSON.stringify(ref);
  }
  return {
    async get(ref) {
      const value = values.get(key(ref));
      if (value === undefined) throw new Error("Missing synthetic credential.");
      return value;
    },
    async has(ref) {
      return values.has(key(ref));
    },
    async set(ref, value) {
      values.set(key(ref), value);
    },
  };
}

export function captureOutput() {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const output: Output = {
    stdout: (data) => stdout.push(data),
    stderr: (data) => stderr.push(data),
    color: false,
  };
  return { output, stdout, stderr };
}

export const log: Logger = {
  step() {},
  info() {},
  warn() {},
  success() {},
  error() {},
};
import { execFileSync } from "node:child_process";
