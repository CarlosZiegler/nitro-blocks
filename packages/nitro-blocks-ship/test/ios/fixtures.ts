import { expect } from "bun:test";
import { generateKeyPairSync } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type {
  Context,
  IosConfig,
  RunOptions,
  RunResult,
  Runner,
  SecretRef,
  SecretStore,
} from "../../src/core/types.ts";

export const keyRef = {
  keychain: { service: "nitro-ship-test", account: "test-key" },
} satisfies SecretRef;
export const exampleIos = {
  project: "ios/NitroUI.xcodeproj",
  scheme: "NitroUI",
  bundleIdentifier: "com.example.nitroui",
  teamId: "ABCD123456",
  appStoreConnect: {
    apiKey: {
      keyId: "KEY1234567",
      issuerId: "00000000-0000-4000-8000-000000000001",
      privateKey: keyRef,
    },
    testflightGroups: ["Internal Testers", "QA"],
  },
} satisfies IosConfig;

export const testKey = generateKeyPairSync("ec", {
  namedCurve: "prime256v1",
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
}).privateKey;

export type Invocation = { command: string; args: string[]; options?: RunOptions };
type Reply = (invocation: Invocation) => RunResult | Promise<RunResult>;

export class FakeRunner implements Runner {
  readonly calls: Invocation[] = [];

  constructor(privateReply: Reply = () => ok()) {
    this.reply = privateReply;
  }

  private readonly reply: Reply;

  async run(command: string, args: string[], options?: RunOptions): Promise<RunResult> {
    const invocation = { command, args, options };
    this.calls.push(invocation);
    return this.reply(invocation);
  }
}

export class FakeSecretStore implements SecretStore {
  readonly reads: SecretRef[] = [];
  readonly writes: SecretRef[] = [];
  private value: string;

  constructor(value = testKey) {
    this.value = value;
  }

  async get(ref: SecretRef): Promise<string> {
    this.reads.push(ref);
    return this.value;
  }

  async set(ref: SecretRef, value: string): Promise<void> {
    this.writes.push(ref);
    this.value = value;
  }

  async has(): Promise<boolean> {
    return this.value !== "";
  }
}

export function ok(stdout = ""): RunResult {
  return { code: 0, stdout, stderr: "" };
}

export function fixture(
  root: string,
  runner = new FakeRunner(),
  secrets = new FakeSecretStore(),
): Context {
  return {
    root,
    config: { app: { name: "NitroUI", version: "1.0.0" }, profiles: {} },
    profileName: "production",
    profile: { distribution: "store", env: { EXAMPLE_BUILD: "production" } },
    ios: exampleIos,
    runner,
    secrets,
    log: { step() {}, info() {}, warn() {}, success() {}, error() {} },
    dryRun: false,
    workDir: join(root, "scratch"),
  };
}

export function appList() {
  return ok(
    JSON.stringify({
      data: [{ id: "1234567890", attributes: { bundleId: exampleIos.bundleIdentifier } }],
    }),
  );
}

/** asc gets the .p8 as a path to a 0600 file; the key is never in its argv or environment. */
export function expectKeyByPath(invocation: Invocation): void {
  const env = invocation.options?.env ?? {};
  expect(env.ASC_PRIVATE_KEY).toBe("");
  expect(JSON.stringify([invocation.args, env])).not.toContain(testKey);
  const path = env.ASC_PRIVATE_KEY_PATH ?? "";
  expect(readFileSync(path, "utf8")).toBe(testKey);
  expect(statSync(path).mode & 0o777).toBe(0o600);
}
