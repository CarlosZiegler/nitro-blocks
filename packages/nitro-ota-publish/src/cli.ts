import { randomBytes } from "node:crypto";
import { generateSigningKey, type SigningKey } from "./sign.ts";
import { keychainAccount, keychainService, loadSigningKey, macKeychain, type KeyStore } from "./keys.ts";

export interface KeyCliDependencies {
  keychain?: KeyStore;
  env?: NodeJS.ProcessEnv;
  stdout?: (text: string) => void;
  stderr?: (text: string) => void;
  now?: Date;
}

const usage = `nitro-ota-keys <command> [options]

  generate --app-id <id> [--key-id <id>]
  public --app-id <id> --key-id <id>

generate stores the Ed25519 seed in the macOS Keychain (service ${keychainService},
account <appId>.<keyId>) and prints only the public key. CI can read a key file
from NITRO_OTA_KEY_FILE instead of the Keychain. The file is JSON with keyId and
privateKeySeedBase64url, mode 0600, and is never printed.`;

export async function main(argv: string[], dependencies: KeyCliDependencies = {}): Promise<number> {
  const stdout = dependencies.stdout ?? ((text: string) => process.stdout.write(text));
  const stderr = dependencies.stderr ?? ((text: string) => process.stderr.write(text));
  try {
    const parsed = parse(argv);
    if (parsed.help) {
      stdout(`${usage}\n`);
      return 0;
    }
    const env = dependencies.env ?? process.env;
    if (parsed.command === "public" && !parsed.keyId && !env.NITRO_OTA_KEY_FILE) {
      throw new Error("public requires --key-id.");
    }
    const keychain = dependencies.keychain ?? macKeychain();
    if (parsed.command === "generate") {
      const keyId = parsed.keyId ?? defaultKeyId(dependencies.now ?? new Date());
      const key = generateSigningKey(keyId);
      await keychain.set(keychainAccount(parsed.appId!, keyId), key.privateKeySeedBase64url);
      stdout(publicText(key, parsed.appId!));
      return 0;
    }
    const key = await loadSigningKey({
      appId: parsed.appId!,
      keyId: parsed.keyId,
      env,
      keychain,
    });
    stdout(publicText(key, parsed.appId!));
    return 0;
  } catch (error) {
    stderr(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
}

function publicText(key: SigningKey, appId: string): string {
  return `keyId: ${key.keyId}\npublicKeyBase64url: ${key.publicKeyBase64url}\nservice: ${keychainService}\naccount: ${keychainAccount(appId, key.keyId)}\n`;
}

function defaultKeyId(now: Date): string {
  const day = now.toISOString().slice(0, 10);
  return `ota-${day}-${randomBytes(4).toString("hex")}`;
}

interface Parsed {
  help: boolean;
  command?: "generate" | "public";
  appId?: string;
  keyId?: string;
}

function parse(argv: string[]): Parsed {
  let help = false;
  let command: "generate" | "public" | undefined;
  let appId: string | undefined;
  let keyId: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") help = true;
    else if (arg === "--app-id") appId = needValue(argv, index++, "--app-id");
    else if (arg === "--key-id") keyId = needValue(argv, index++, "--key-id");
    else if (arg === "generate" || arg === "public") {
      if (command) throw new Error("Pass one command. See nitro-ota-keys --help.");
      command = arg;
    } else {
      throw new Error(`Unknown argument ${arg}. See nitro-ota-keys --help.`);
    }
  }
  if (help && !command) return { help: true };
  if (!command) throw new Error("Pass generate or public. See nitro-ota-keys --help.");
  if (!appId) throw new Error("--app-id is required.");
  return { help, command, appId, keyId };
}

function needValue(argv: string[], index: number, flag: string): string {
  const value = argv[index + 1];
  if (!value || value.startsWith("--")) throw new Error(`${flag} needs a value.`);
  return value;
}
