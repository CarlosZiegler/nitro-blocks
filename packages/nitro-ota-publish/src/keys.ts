import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { base64UrlToBytes, bytesToBase64Url } from "./base64url.ts";
import { publicRawFromSeed, signingKey, type SigningKey } from "./sign.ts";

export const keychainService = "nitro-ota";

export interface KeyStore {
  get(account: string): Promise<string | undefined>;
  set(account: string, value: string): Promise<void>;
}

export function keychainAccount(appId: string, keyId: string): string {
  return `${appId}.${keyId}`;
}

export async function loadSigningKey(options: {
  appId: string;
  keyId?: string;
  env?: NodeJS.ProcessEnv;
  keychain?: KeyStore;
}): Promise<SigningKey> {
  const env = options.env ?? process.env;
  const file = env.NITRO_OTA_KEY_FILE;
  if (file) {
    const loaded = await readKeyFile(file);
    if (options.keyId && loaded.keyId !== options.keyId) {
      throw new Error(`The key file is for ${loaded.keyId}, not ${options.keyId}.`);
    }
    return loaded;
  }
  if (!options.keyId) throw new Error("Pass a key id, or set NITRO_OTA_KEY_FILE for CI.");
  const store = options.keychain ?? macKeychain();
  const seed = await store.get(keychainAccount(options.appId, options.keyId));
  if (!seed) {
    throw new Error(
      `No signing key in Keychain item ${keychainService} / ${keychainAccount(options.appId, options.keyId)}.`,
    );
  }
  return signingKey(options.keyId, seedBytes(seed));
}

export async function readKeyFile(path: string): Promise<SigningKey> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readFile(path, "utf8"));
  } catch {
    throw new Error("Cannot read the OTA key file. Check the path and permissions.");
  }
  if (!parsed || typeof parsed !== "object") throw new Error("The OTA key file must be a JSON object.");
  const record = parsed as { keyId?: unknown; privateKeySeedBase64url?: unknown };
  if (typeof record.keyId !== "string" || typeof record.privateKeySeedBase64url !== "string") {
    throw new Error("The OTA key file needs keyId and privateKeySeedBase64url.");
  }
  return signingKey(record.keyId, seedBytes(record.privateKeySeedBase64url));
}

export function macKeychain(): KeyStore {
  return {
    async get(account) {
      const result = await security(["find-generic-password", "-s", keychainService, "-a", account, "-w"]);
      if (result.code !== 0) return undefined;
      const value = result.stdout.replace(/\n$/, "");
      return value || undefined;
    },
    async set(account, value) {
      assertKeychainName(account);
      const input = `add-generic-password -U -s ${quote(keychainService)} -a ${quote(account)} -w ${quote(value)}\n`;
      const result = await security(["-i"], input);
      const stored = await this.get(account);
      if (result.code !== 0 || stored !== value) {
        throw new Error(
          `Cannot verify Keychain item ${keychainService} / ${account}. Unlock the login Keychain and retry.`,
        );
      }
    },
  };
}

export function publicKeyBase64UrlFromSeed(seedBase64Url: string): string {
  return bytesToBase64Url(publicRawFromSeed(seedBytes(seedBase64Url)));
}

function seedBytes(value: string): Uint8Array {
  let bytes: Uint8Array;
  try {
    bytes = base64UrlToBytes(value);
  } catch {
    throw new Error("The signing key is not an Ed25519 seed.");
  }
  if (bytes.byteLength !== 32) throw new Error("The signing key is not an Ed25519 seed.");
  return bytes;
}

function assertKeychainName(value: string): void {
  if (/[\r\n\0"]/.test(value)) throw new Error("Keychain account names must be a single line.");
}

function quote(value: string): string {
  return `"${value.replace(/["\\]/g, "\\$&")}"`;
}

function security(args: string[], input?: string): Promise<{ code: number; stdout: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn("security", args, { stdio: ["pipe", "pipe", "pipe"] });
    const stdout: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? 1, stdout: Buffer.concat(stdout).toString("utf8") }));
    if (input !== undefined) child.stdin.end(input);
    else child.stdin.end();
  });
}
