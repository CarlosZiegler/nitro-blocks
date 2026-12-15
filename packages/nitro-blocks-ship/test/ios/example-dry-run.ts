import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Context, Runner, SecretStore } from "../../src/core/types.ts";
import { iosProvider } from "../../src/ios/index.ts";

const [command, flag, option] = process.argv.slice(2);
if (
  (command !== "build" && command !== "submit") ||
  flag !== "--dry-run" ||
  (option && option !== "--skip-wait")
) {
  throw new Error("Usage: node example-dry-run.ts build|submit --dry-run [--skip-wait]");
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../apps/example");
const log = (message: string) => console.log(message);
const runner: Runner = {
  async run(executable, args, options) {
    const env = Object.entries(options?.env ?? {}).map(
      ([key, value]) =>
        `${key}=${JSON.stringify(options?.redact?.includes(value) ? "<redacted>" : value)}`,
    );
    const invocation = [
      ...env,
      ...[executable, ...args].map((argument) => JSON.stringify(argument)),
    ];
    log(`[dry-run] (cwd=${JSON.stringify(options?.cwd)}) ${invocation.join(" ")}`);
    return { code: 0, stdout: "", stderr: "" };
  },
};
function unexpectedSecretAccess(): never {
  throw new Error("A dry-run must not access the SecretStore.");
}
const secrets: SecretStore = {
  get: unexpectedSecretAccess,
  set: unexpectedSecretAccess,
  has: unexpectedSecretAccess,
};
const ctx: Context = {
  root,
  dryRun: true,
  config: { app: { name: "NitroUI", version: "1.0.0" }, profiles: {} },
  ios: {
    project: "ios/NitroUI.xcodeproj",
    scheme: "NitroUI",
    bundleIdentifier: "com.example.nitroui",
    appStoreConnect: {
      apiKey: {
        keyId: "EXAMPLEKEY",
        issuerId: "00000000-0000-4000-8000-000000000001",
        privateKey: { keychain: { service: "nitro-ship.example", account: "app-store-connect" } },
      },
      testflightGroups: ["Internal Testers"],
    },
  },
  profileName: "production",
  profile: { distribution: "store" },
  runner,
  secrets,
  workDir: join(tmpdir(), "nitro-ship-ios-dry-run"),
  log: { step: log, info: log, warn: log, success: log, error: log },
};

if (command === "build") {
  const buildNumber = await iosProvider.nextBuildNumber(ctx);
  await iosProvider.build(ctx, { buildNumber });
} else {
  const result = await iosProvider.submit(
    ctx,
    {
      platform: "ios",
      artifactPath: join(root, "build", "nitro-ship", "ios-1.0.0-42.ipa"),
      version: "1.0.0",
      buildNumber: "42",
    },
    { skipWait: option === "--skip-wait" },
  );
  log(result.message);
}
