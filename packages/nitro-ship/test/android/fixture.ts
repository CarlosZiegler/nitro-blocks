import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  AndroidConfig,
  Context,
  RunOptions,
  RunResult,
  SecretRef,
} from "../../src/core/types.ts";

export type Command = { command: string; args: string[]; options?: RunOptions };

export function testContext(root: string, workDir: string, dryRun = false) {
  const calls: Command[] = [];
  const plan: string[] = [];
  const gets: SecretRef[] = [];
  const sets: { ref: SecretRef; value: string }[] = [];
  const values = new Map<string, string>();
  let commandHandler: (call: Command) => Promise<RunResult> = async () => ({
    code: 0,
    stdout: "",
    stderr: "",
  });
  const android: AndroidConfig = {
    projectDir: "android",
    applicationId: "com.example.nitroui",
    keystore: {
      path: { env: "KEY_PATH" },
      storePassword: { env: "STORE_PASSWORD" },
      keyPassword: { env: "KEY_PASSWORD" },
      keyAlias: "upload",
    },
    play: { serviceAccount: { env: "PLAY_JSON" }, track: "internal", releaseStatus: "completed" },
  };
  const profile = { distribution: "store", env: { ANDROID_HOME: join(root, "sdk") } } as const;
  const log = (message: string) => {
    plan.push(message);
  };
  const ctx: Context = {
    root,
    workDir,
    dryRun,
    profileName: "production",
    config: {
      app: { name: "NitroUI", version: "1.0" },
      android,
      profiles: { production: profile },
    },
    profile,
    android,
    runner: {
      async run(command, args, options) {
        const call = { command, args, options };
        calls.push(call);
        if (!dryRun) return commandHandler(call);
        const redact = new Set(options?.redact);
        const argv = [command, ...args].map((arg) =>
          JSON.stringify(redact.has(arg) ? "[redacted]" : arg),
        );
        const env = Object.entries(options?.env ?? {}).map(
          ([name, value]) => `${name}=${JSON.stringify(redact.has(value) ? "[redacted]" : value)}`,
        );
        log(`(cwd ${options?.cwd ?? root}) ${[...env, ...argv].join(" ")}`);
        return { code: 0, stdout: "", stderr: "" };
      },
    },
    secrets: {
      async get(ref) {
        gets.push(ref);
        const value = values.get(JSON.stringify(ref));
        if (value === undefined) throw new Error("Missing fake secret");
        return value;
      },
      async set(ref, value) {
        sets.push({ ref, value });
        values.set(JSON.stringify(ref), value);
      },
      async has(ref) {
        return values.has(JSON.stringify(ref));
      },
    },
    log: { step: log, info: log, warn: log, success: log, error: log },
  };
  return {
    ctx,
    calls,
    gets,
    sets,
    plan,
    android,
    secret(ref: SecretRef, value: string) {
      values.set(JSON.stringify(ref), value);
    },
    run(handler: typeof commandHandler) {
      commandHandler = handler;
    },
  };
}

export async function tempProject(
  run: (fixture: ReturnType<typeof testContext>, directory: string) => Promise<void>,
  dryRun = false,
) {
  const directory = await realpath(await mkdtemp(join(tmpdir(), "nitro-ship-android-test-")));
  const root = join(directory, "app");
  const workDir = join(directory, "scratch");
  const fixture = testContext(root, workDir, dryRun);
  try {
    await Promise.all([mkdir(join(root, "android", "app"), { recursive: true }), mkdir(workDir)]);
    await writeFile(
      join(root, "android", "app", "build.gradle.kts"),
      `android {
    compileSdk = 36
    ndkVersion = "29.0.14206865"
    defaultConfig {
        versionCode = 12
    }
}
`,
    );
    return await run(fixture, directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
